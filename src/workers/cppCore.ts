// Compiles learner C++ with clang (WebAssembly build) and runs it on a small WASI layer.
// Shared by the browser worker and the lesson verifier; each supplies its own toolchain.

import { ConsoleStdout, Fd, WASI, WASIProcExit, wasi as wasiDefs } from "@bjorn3/browser_wasi_shim";
import type { RunError, TestResult } from "../runners/types.ts";
import { stripComments } from "../grading/checks.ts";
import { CPP_FLAGS, GRADE_PRELUDE, PCH_SOURCE, gradeEpilogue } from "./cppHarness.ts";

export type ClangFiles = Record<string, unknown>;
export type RunClang = (
  args: string[],
  files: ClangFiles,
  options: { stdout?: (b: Uint8Array | null) => void; stderr?: (b: Uint8Array | null) => void; decodeASCII?: boolean },
) => Promise<ClangFiles> | ClangFiles | undefined;

export interface CppToolchain {
  runClang: RunClang;
  pch: Uint8Array;
}

export interface CppRequest {
  code: string;
  mode: "run" | "grade";
  testCode?: string;
  strict?: boolean;
  stdinLines?: string[];
  readLine?: (prompt: string) => string | null;
  onStream?: (stream: "stdout" | "stderr", text: string) => void;
  /** Called once compiling has finished and the program is about to start. */
  onCompiled?: () => void;
}

export interface CppResult {
  error: RunError | null;
  stdout: string;
  tests: TestResult[];
}

const MARK = "\x1eRL|";

function decodeAll(chunks: Uint8Array[]): string {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const all = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return new TextDecoder().decode(all);
}

async function compile(tc: CppToolchain, source: string, warnings: boolean) {
  const err: Uint8Array[] = [];
  const capture = (b: Uint8Array | null) => {
    if (b) err.push(new Uint8Array(b));
  };
  const args = ["clang++", ...CPP_FLAGS, "-Wl,--stack-first", warnings ? "-Wall" : "-w", "-include-pch", "redline.pch", "main.cpp", "-o", "main.wasm"];
  try {
    const files = (await tc.runClang(args, { "main.cpp": source, "redline.pch": tc.pch, "redline.h": PCH_SOURCE }, { stdout: capture, stderr: capture, decodeASCII: false })) ?? {};
    const wasm = files["main.wasm"];
    return { wasm: wasm instanceof Uint8Array ? wasm : null, diagnostics: decodeAll(err) };
  } catch (e) {
    const diagnostics = decodeAll(err);
    if (e && typeof e === "object" && "code" in e) return { wasm: null, diagnostics };
    throw e;
  }
}

/** Turns clang/wasm-ld output into a friendly error pointing at the learner's line. */
export function compileError(diagnostics: string, codeLines: number): RunError {
  const lines = diagnostics.split("\n").filter((l) => l.trim() && !/^\d+ (error|warning)s? generated\.$/.test(l.trim()));
  const first = lines.find((l) => /\berror\b/.test(l)) ?? lines[0] ?? "The compiler rejected the code.";
  let line: number | null = null;
  let message = first;
  const located = /^(main\.cpp|tests|redline):(\d+):\d+: (?:fatal )?error: (.*)$/.exec(first);
  if (located) {
    message = located[3];
    if (located[1] === "main.cpp") {
      line = Number(located[2]);
      if (line < 1 || line > codeLines) line = null;
    } else {
      message = `The checks couldn't use your code: ${located[3]}. Check the names and types the task asks for.`;
    }
  } else if (/undefined symbol: (_start|main)\b|undefined symbol: __main_argc_argv/.test(diagnostics)) {
    message = "There is no int main() to run. Add one, or press Check my code to test your functions.";
  } else {
    const undefinedSym = /undefined symbol: (.+)$/m.exec(diagnostics);
    if (undefinedSym) message = `${undefinedSym[1].trim()} is declared but never defined.`;
  }
  if (located && located[1] !== "main.cpp") {
    // Errors inside the checks mean something the task asks for is missing: list them briefly.
    const problems = [...new Set([...diagnostics.matchAll(/^(?:tests|redline):\d+:\d+: (?:fatal )?error: (.*)$/gm)].map((m) => m[1]))];
    return { type: "CompileError", message, line: null, traceback: ["The checks need things your code doesn't have yet:", ...problems.slice(0, 8).map((p) => `- ${p}`)].join("\n") };
  }
  const traceback = lines.filter((l) => !l.startsWith("redline:")).join("\n").replace(/^wasm-ld: /gm, "linker: ");
  return { type: "CompileError", message, line, traceback: traceback || message };
}

function trapError(err: unknown): RunError {
  const raw = err instanceof Error ? err.message : String(err);
  let message = raw;
  if (/unreachable/.test(raw)) message = "Your program crashed: it called abort() or an assert failed.";
  else if (/out of bounds/.test(raw)) message = "Your program used memory it doesn't own, such as reading past the end of an array.";
  else if (/divide by zero|remainder by zero/.test(raw)) message = "Your program divided a whole number by zero.";
  else if (/call stack|stack size|too much recursion/i.test(raw)) message = "Too much recursion: the call stack overflowed. Check your base case.";
  return { type: "RuntimeError", message, line: null, traceback: `RuntimeError: ${message}` };
}

class StdinFd extends Fd {
  private pending = new Uint8Array(0);
  private eof = false;
  private readonly nextLine: () => string | null;
  constructor(nextLine: () => string | null) {
    super();
    this.nextLine = nextLine;
  }
  fd_fdstat_get() {
    return { ret: 0, fdstat: new wasiDefs.Fdstat(wasiDefs.FILETYPE_CHARACTER_DEVICE, 0) };
  }
  fd_read(size: number) {
    if (!this.pending.length && !this.eof) {
      const line = this.nextLine();
      if (line === null) this.eof = true;
      else this.pending = new TextEncoder().encode(line + "\n");
    }
    const data = this.pending.slice(0, size);
    this.pending = this.pending.slice(data.length);
    return { ret: 0, data };
  }
}

export async function runCpp(tc: CppToolchain, request: CppRequest): Promise<CppResult> {
  const codeLines = request.code.split("\n").length;
  const stdinLines = [...(request.stdinLines ?? [])];
  const grading = request.mode === "grade";
  const source = grading
    ? GRADE_PRELUDE +
      request.code +
      "\n" +
      gradeEpilogue({
        source: stripComments(request.code, "cpp"),
        rawSource: request.code,
        stdin: stdinLines.map((l) => l + "\n").join(""),
        lenient: !request.strict,
        testCode: request.testCode ?? "",
      })
    : request.code;

  if (!grading && !/\bmain\s*\(/.test(stripComments(request.code, "cpp"))) {
    const message = "There is no int main() to run. Add one, or press Check my code to test your functions.";
    return { error: { type: "CompileError", message, line: null, traceback: message }, stdout: "", tests: [] };
  }
  const { wasm, diagnostics } = await compile(tc, source, !grading);
  if (!wasm) return { error: compileError(diagnostics, codeLines), stdout: "", tests: [] };
  if (diagnostics.trim()) request.onStream?.("stderr", diagnostics.replace(/\n?$/, "\n"));

  let stdout = "";
  let pendingText = "";
  const names: string[] = [];
  const results = new Map<string, TestResult>();
  let current: string | null = null;

  const userText = (text: string) => {
    if (!text) return;
    stdout += text;
    request.onStream?.("stdout", text);
  };
  const record = (line: string) => {
    const [kind, name = "", message = ""] = line.split("|");
    if (kind === "LIST") names.push(name);
    else if (kind === "START") current = name;
    else if (kind === "PASS" || kind === "FAIL") {
      results.set(name, { name, passed: kind === "PASS", message: message.replace(/\\n/g, "\n").replace(/\\\\/g, "\\") });
      current = null;
    }
  };
  const decoder = new TextDecoder();
  const onStdout = (bytes: Uint8Array) => {
    let text = pendingText + decoder.decode(bytes, { stream: true });
    pendingText = "";
    if (!grading) return userText(text);
    for (;;) {
      const at = text.indexOf(MARK);
      if (at === -1) {
        // Hold back a trailing fragment that might be the start of a marker.
        const keep = text.lastIndexOf("\x1e");
        if (keep !== -1) {
          userText(text.slice(0, keep));
          pendingText = text.slice(keep);
        } else userText(text);
        return;
      }
      userText(text.slice(0, at));
      const end = text.indexOf("\n", at);
      if (end === -1) {
        pendingText = text.slice(at);
        return;
      }
      record(text.slice(at + MARK.length, end));
      text = text.slice(end + 1);
    }
  };
  const errDecoder = new TextDecoder();
  const onStderr = (bytes: Uint8Array) => request.onStream?.("stderr", errDecoder.decode(bytes, { stream: true }));

  const stdin = new StdinFd(() => {
    if (stdinLines.length && !grading) return stdinLines.shift()!;
    if (grading) return null;
    return request.readLine ? request.readLine("") : null;
  });
  const wasi = new WASI(["main"], [], [stdin, new ConsoleStdout(onStdout), new ConsoleStdout(onStderr)], { debug: false });

  request.onCompiled?.();
  let error: RunError | null = null;
  let exitCode = 0;
  try {
    const module = await WebAssembly.compile(wasm as BufferSource);
    const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: wasi.wasiImport });
    exitCode = wasi.start(instance as unknown as { exports: { memory: WebAssembly.Memory; _start: () => unknown } });
  } catch (e) {
    if (e instanceof WASIProcExit) exitCode = e.code;
    else error = trapError(e);
  }
  if (pendingText) userText(pendingText.replace(/\x1e/g, ""));

  if (!grading) {
    if (!error && exitCode !== 0) request.onStream?.("stderr", `Program exited with code ${exitCode}\n`);
    return { error, stdout, tests: [] };
  }

  const tests: TestResult[] = [];
  for (const name of names) {
    const r = results.get(name);
    if (r) tests.push(r);
    else if (name === current && error) tests.push({ name, passed: false, message: error.message });
    else if (name === current) tests.push({ name, passed: false, message: `Your program exited (code ${exitCode}) during this check.` });
    else tests.push({ name, passed: false, message: "Not run, because the program stopped during an earlier check." });
  }
  if (error && current === null && results.size === 0) return { error, stdout, tests: [] };
  return { error: null, stdout, tests };
}
