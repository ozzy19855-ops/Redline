// Builds and grades Rust programs. Execution is pluggable: the browser worker uses the
// official Rust Playground, the lesson verifier uses a local rustc.

import type { RunError, TestResult } from "../runners/types.ts";
import { stripComments } from "../grading/checks.ts";

export interface RustExecution {
  /** True when the program compiled (even if it then panicked). */
  compiled: boolean;
  stdout: string;
  stderr: string;
  /** Set when the run was stopped for taking too long. */
  timedOut?: boolean;
}

export type RustExecutor = (source: string) => Promise<RustExecution>;

export interface RustRequest {
  code: string;
  mode: "run" | "grade";
  testCode?: string;
  strict?: boolean;
  onStream?: (stream: "stdout" | "stderr", text: string) => void;
}

export interface RustResult {
  error: RunError | null;
  stdout: string;
  tests: TestResult[];
}

const MARK = "\x1eRL|";

/** Goes on the first line, before the learner's code, so line numbers still match the editor. */
const PRELUDE =
  "#![allow(dead_code, unused_variables, unused_imports, unused_mut, unused_assignments, unused_macros)] " +
  "macro_rules! print { ($($a:tt)*) => { $crate::__rl::out(&format!($($a)*)) }; } " +
  'macro_rules! println { () => { $crate::__rl::out("\\n") }; ($($a:tt)*) => { $crate::__rl::out(&(format!($($a)*) + "\\n")) }; } ';

function rawString(text: string): string {
  let hashes = "#";
  while (text.includes(`"${hashes}`)) hashes += "#";
  return `r${hashes}"${text}"${hashes}`;
}

function epilogue(opts: { hasMain: boolean; source: string; lenient: boolean; testCode: string; codeLines: number }): string {
  return `
mod __rl {
    use std::cell::RefCell;
    use std::io::Write;
    thread_local! {
        static BUF: RefCell<String> = RefCell::new(String::new());
        static CACHE: RefCell<Option<String>> = RefCell::new(None);
        pub static LAST_PANIC: RefCell<String> = RefCell::new(String::new());
    }
    pub const SOURCE: &str = ${rawString(opts.source)};
    pub const LENIENT: bool = ${opts.lenient};
    pub const CODE_LINES: u32 = ${opts.codeLines};
    pub fn out(s: &str) {
        BUF.with(|b| b.borrow_mut().push_str(s));
        let _ = std::io::stdout().write_all(s.as_bytes());
    }
    pub fn emit(line: &str) {
        let mut o = std::io::stdout();
        let _ = o.flush();
        let _ = o.write_all(format!("\\x1eRL|{}\\n", line.replace('\\\\', "\\\\\\\\").replace('\\n', "\\\\n")).as_bytes());
        let _ = o.flush();
    }
    pub fn output() -> String {
        if let Some(s) = CACHE.with(|c| c.borrow().clone()) {
            return s;
        }
        ${opts.hasMain ? `let start = BUF.with(|b| b.borrow().len());
        let _ = crate::__user_main();
        let s = BUF.with(|b| b.borrow()[start..].to_string());` : `let s: String = panic!("Your program needs a fn main().");`}
        CACHE.with(|c| *c.borrow_mut() = Some(s.clone()));
        s
    }
    pub fn capture<F: FnOnce()>(f: F) -> String {
        let start = BUF.with(|b| b.borrow().len());
        f();
        BUF.with(|b| b.borrow()[start..].to_string())
    }
    pub fn loose(s: &str) -> String {
        if !LENIENT {
            return s.to_string();
        }
        s.chars().filter(|c| !c.is_whitespace() && !matches!(c, ',' | '.' | '!')).flat_map(|c| c.to_lowercase()).collect()
    }
    pub fn printed(text: &str) -> bool {
        loose(&output()).contains(&loose(text))
    }
    pub fn lines(text: &str) -> Vec<String> {
        let mut v: Vec<String> = text.lines().map(|l| l.trim_end().to_string()).collect();
        while v.last().map_or(false, |l| l.is_empty()) {
            v.pop();
        }
        v
    }
    pub fn count(haystack: &str, needle: &str) -> usize {
        let n = loose(needle);
        if n.is_empty() { 0 } else { loose(haystack).matches(n.as_str()).count() }
    }
    pub fn has(text: &str) -> bool {
        SOURCE.contains(text)
    }
    pub fn check<F: FnOnce()>(name: &str, f: F) {
        emit(&format!("START|{}", name));
        LAST_PANIC.with(|p| p.borrow_mut().clear());
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(f));
        match result {
            Ok(()) => emit(&format!("PASS|{}|", name)),
            Err(_) => {
                let message = LAST_PANIC.with(|p| p.borrow().clone());
                emit(&format!("FAIL|{}|{}", name, message));
            }
        }
    }
    pub fn install_hook() {
        std::panic::set_hook(Box::new(|info| {
            let payload = info.payload();
            let text = if let Some(s) = payload.downcast_ref::<&str>() {
                s.to_string()
            } else if let Some(s) = payload.downcast_ref::<String>() {
                s.clone()
            } else {
                "panicked".to_string()
            };
            let located = match info.location() {
                Some(loc) if loc.file().ends_with("main.rs") && loc.line() <= CODE_LINES => format!("{} (line {})", text, loc.line()),
                _ => text,
            };
            LAST_PANIC.with(|p| *p.borrow_mut() = located);
        }));
    }
}

macro_rules! check { ($name:expr, $body:block) => { $crate::__rl::check($name, || $body) }; }
macro_rules! expect { ($cond:expr, $msg:expr) => { if !($cond) { panic!("{}", $msg); } }; }
macro_rules! eq {
    ($actual:expr, $expected:expr) => {
        match (&$actual, &$expected) {
            (actual, expected) => {
                if *actual != *expected { panic!("Expected {:?} but got {:?}.", expected, actual); }
            }
        }
    };
}
macro_rules! near {
    ($actual:expr, $expected:expr) => {{
        let actual: f64 = ($actual) as f64;
        let expected: f64 = ($expected) as f64;
        if (actual - expected).abs() > 1e-6 { panic!("Expected about {} but got {}.", expected, actual); }
    }};
}
macro_rules! output { () => { $crate::__rl::output() }; }
macro_rules! printed { ($text:expr) => { $crate::__rl::printed($text) }; }
macro_rules! lines { () => { $crate::__rl::lines(&$crate::__rl::output()) }; }
macro_rules! has { ($text:expr) => { $crate::__rl::has($text) }; }
macro_rules! capture { ($body:block) => { $crate::__rl::capture(|| $body) }; }

fn __rl_tests() {
${opts.testCode}
}

fn main() {
    __rl::install_hook();
    ${opts.hasMain ? `if std::panic::catch_unwind(|| { __rl::output(); }).is_err() {
        let message = __rl::LAST_PANIC.with(|p| p.borrow().clone());
        __rl::emit(&format!("PANIC|{}", message));
    }` : ""}
    __rl_tests();
}
`;
}

const NOISE = /^\s*(Compiling|Finished|Running|Blocking|Downloading|Updating|warning: `playground`)\b.*$|^\s*= note: `#\[warn\(.*$/;

export function cleanStderr(stderr: string): string {
  return stderr
    .split("\n")
    .filter((l) => !NOISE.test(l))
    .join("\n")
    .replace(/^\n+/, "");
}

function compileError(stderr: string, codeLines: number): RunError {
  const text = cleanStderr(stderr);
  const blocks = text.split(/\n(?=error)/);
  const first = blocks.find((b) => /^error/.test(b)) ?? text;
  const headline = /^error(?:\[(E\d+)\])?: (.*)$/m.exec(first);
  const where = /-->\s*(?:src\/)?main\.rs:(\d+):\d+/.exec(first);
  let line = where ? Number(where[1]) : null;
  let message = headline ? headline[2] + (headline[1] ? ` (${headline[1]})` : "") : "The compiler rejected the code.";
  if (line !== null && line > codeLines) {
    line = null;
    const problems = [...new Set(blocks.filter((b) => /^error/.test(b)).map((b) => /^error(?:\[E\d+\])?: (.*)$/m.exec(b)?.[1]).filter((p) => p && !/^aborting due to/.test(p)))];
    message = `The checks couldn't use your code: ${headline?.[2] ?? "it doesn't match what the task asks for"}. Check the names and types the task asks for.`;
    return { type: "CompileError", message, line, traceback: ["The checks need things your code doesn't have yet:", ...problems.slice(0, 8).map((p) => `- ${p}`)].join("\n") };
  }
  if (/`main` function not found/.test(text)) message = "There is no fn main() to run. Add one, or press Check my code to test your functions.";
  return { type: "CompileError", message, line, traceback: text.trim() || message };
}

function panicError(stderr: string, codeLines: number): RunError | null {
  const m = /thread '[^']*'(?: \(\d+\))? panicked at (?:src\/)?main\.rs:(\d+):\d+:\n([\s\S]*?)(?:\nnote: |$)/.exec(stderr);
  if (!m) return null;
  const line = Number(m[1]);
  const message = m[2].trim();
  return { type: "Panic", message, line: line <= codeLines ? line : null, traceback: `thread 'main' panicked at line ${m[1]}:\n${message}` };
}

export async function runRust(execute: RustExecutor, request: RustRequest): Promise<RustResult> {
  const codeLines = request.code.split("\n").length;
  const grading = request.mode === "grade";
  const hasMain = /\bfn\s+main\s*\(/.test(stripComments(request.code, "rust"));

  if (!grading) {
    if (!hasMain) {
      const message = "There is no fn main() to run. Add one, or press Check my code to test your functions.";
      return { error: { type: "CompileError", message, line: null, traceback: message }, stdout: "", tests: [] };
    }
    const r = await execute(request.code);
    if (!r.compiled) return { error: compileError(r.stderr, codeLines), stdout: "", tests: [] };
    if (r.stdout) request.onStream?.("stdout", r.stdout);
    const err = panicError(r.stderr, codeLines);
    const extra = cleanStderr(r.stderr).replace(/thread '[^']*'(?: \(\d+\))? panicked at[\s\S]*$/, "").trim();
    if (extra) request.onStream?.("stderr", extra + "\n");
    if (r.timedOut) return { error: { type: "TimeoutError", message: "The program took too long.", line: null, traceback: "The program took too long and was stopped." }, stdout: r.stdout, tests: [] };
    return { error: err, stdout: r.stdout, tests: [] };
  }

  const userCode = hasMain ? request.code.replace(/\bfn(\s+)main(\s*)\(/, "fn$1__user_main$2(") : request.code;
  const source =
    PRELUDE +
    userCode +
    "\n" +
    epilogue({ hasMain, source: stripComments(request.code, "rust"), lenient: !request.strict, testCode: request.testCode ?? "", codeLines });
  const r = await execute(source);
  if (!r.compiled) return { error: compileError(r.stderr, codeLines), stdout: "", tests: [] };

  const names = [...(request.testCode ?? "").matchAll(/check!\(\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
  const results = new Map<string, TestResult>();
  let current: string | null = null;
  let panic: string | null = null;
  let shown = "";
  for (const part of r.stdout.split(MARK)) {
    if (part === r.stdout.split(MARK)[0]) {
      shown += part;
      continue;
    }
    const nl = part.indexOf("\n");
    const record = nl === -1 ? part : part.slice(0, nl);
    shown += nl === -1 ? "" : part.slice(nl + 1);
    const [kind, name = "", ...rest] = record.split("|");
    const message = rest.join("|").replace(/\\n/g, "\n").replace(/\\\\/g, "\\");
    if (kind === "START") current = name;
    else if (kind === "PASS" || kind === "FAIL") {
      results.set(name, { name, passed: kind === "PASS", message });
      current = null;
    } else if (kind === "PANIC") panic = rest.length ? [name, ...rest].join("|") : name;
  }
  if (shown) request.onStream?.("stdout", shown);
  if (panic) request.onStream?.("stderr", `Your program panicked: ${panic}\n`);

  const crash = r.timedOut ? "The program took too long and was stopped." : panicError(r.stderr, codeLines)?.message ?? "The program stopped unexpectedly.";
  const tests: TestResult[] = names.map((name) => {
    const res = results.get(name);
    if (res) return res;
    if (name === current) return { name, passed: false, message: crash };
    return { name, passed: false, message: "Not run, because the program stopped during an earlier check." };
  });
  return { error: null, stdout: shown, tests };
}
