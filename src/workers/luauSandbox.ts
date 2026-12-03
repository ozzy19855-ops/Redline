// Runs learner Luau with print/input, a simulated task scheduler and Luau-side tests.
// Shared by the browser worker and the lesson verifier.

import type { RunError, TestResult } from "../runners/types.ts";
import { stripComments } from "../grading/checks.ts";
import { LUAU_PRELUDE } from "./luauPrelude.ts";

export interface LuauRequest {
  code: string;
  mode: "run" | "grade";
  testCode?: string;
  strict?: boolean;
  stdinLines?: string[];
  readLine?: (prompt: string) => string | null;
  onStream?: (stream: "stdout" | "stderr", text: string) => void;
}

export interface LuauResult {
  error: RunError | null;
  stdout: string;
  tests: TestResult[];
}

type LuauModule = typeof import("luau-web");
let modulePromise: Promise<LuauModule> | null = null;
export const loadLuau = () =>
  (modulePromise ??= import("luau-web").then((mod) => {
    mod.InternalLuauWasmModule?.options?.set("LUA_INTEROP_CORE_SILENCE_WARNINGS", true);
    return mod;
  }));

const CHUNK = "main.luau";

function toRunError(err: unknown, codeLines: number): RunError {
  const raw = err instanceof Error ? err.message : String(err);
  const name = err instanceof Error && err.name === "CompileError" ? "SyntaxError" : "Error";
  const match = /\[string "main\.luau"\]:(\d+): ([\s\S]*)/.exec(raw);
  let line = match ? Number(match[1]) : null;
  if (line !== null && (line < 1 || line > codeLines)) line = null;
  const message = (match ? match[2] : raw.replace(/\s*stack traceback:[\s\S]*$/, "")).trim();
  return { type: name, message, line, traceback: `${name}: ${message}${line ? `\n    at main.luau line ${line}` : ""}` };
}

export async function runLuau(request: LuauRequest): Promise<LuauResult> {
  const { LuauState } = await loadLuau();
  const stdin = [...(request.stdinLines ?? [])];
  let stdout = "";
  const tests: TestResult[] = [];
  const env = {
    SOURCE: stripComments(request.code, "luau"),
    __write: (stream: string, text: string) => {
      if (stream === "stdout") stdout += text;
      request.onStream?.(stream === "stderr" ? "stderr" : "stdout", text);
    },
    __input: (prompt: string) => {
      if (stdin.length) return stdin.shift()!;
      return request.readLine ? request.readLine(prompt) : null;
    },
    __report: (name: string, passed: boolean, message: string) => {
      tests.push({ name: String(name), passed: Boolean(passed), message: String(message ?? "") });
    },
  };
  const state = await LuauState.createAsync(env);
  const codeLines = request.code.split("\n").length;
  try {
    const prelude = state.loadstring(LUAU_PRELUDE.replace("__LENIENT", request.strict ? "false" : "true"), "prelude", true);
    await prelude();

    // The learner's code and the checks share one function so tests can see top-level locals.
    // The wrapper sits on line 1 so error line numbers match the editor.
    const tests_ = request.mode === "grade" && request.testCode ? `\n${request.testCode}` : "";
    let main;
    try {
      main = state.loadstring(`__spawnMain(function() ${request.code}${tests_}\nend)`, CHUNK, true);
    } catch (err) {
      return { error: toRunError(err, codeLines), stdout, tests: [] };
    }
    try {
      await main();
      await (state.env.global.get("__drain") as () => Promise<void>)();
    } catch (err) {
      return { error: toRunError(err, codeLines), stdout, tests: [] };
    }
    if (request.mode === "grade") {
      try {
        await (state.env.global.get("__runTests") as () => Promise<void>)();
      } catch (err) {
        return { error: toRunError(err, codeLines), stdout, tests };
      }
    }
    return { error: null, stdout, tests };
  } finally {
    state.destroy();
  }
}
