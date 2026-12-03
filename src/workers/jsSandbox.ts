// Runs learner JavaScript with a Node-style console, simulated timers and a test
// harness. Shared by the browser worker and the lesson verifier.

import { loose, stripComments } from "../grading/checks.ts";
import type { RunError, TestResult } from "../runners/types";
import { formatLog, inspect } from "./inspect.ts";

export interface SandboxRequest {
  code: string;
  mode: "run" | "grade";
  testCode?: string;
  strict?: boolean;
  stdinLines?: string[];
  /** Blocking read for prompt() once stdinLines run out; null means end of input. */
  readLine?: (prompt: string) => string | null;
  onStream?: (stream: "stdout" | "stderr", text: string) => void;
  /** Original source shown to `source` / `rawSource` checks when `code` was compiled from another language. */
  sourceText?: string;
}

export interface SandboxResult {
  error: RunError | null;
  stdout: string;
  tests: TestResult[];
}

// The async wrapper adds two header lines, plus our "use strict" line.
const LINE_OFFSET = 3;
const MAX_VIRTUAL_MS = 10 * 60 * 1000;
const MAX_TIMER_CALLBACKS = 200_000;

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (...args: string[]) => () => Promise<unknown>;

class LooseText extends String {
  private readonly loose: boolean;
  constructor(text: string, lenient: boolean) {
    super(text);
    this.loose = lenient;
  }
  includes(search: string, position?: number): boolean {
    if (super.includes(search, position)) return true;
    return this.loose && loose(this.toString()).includes(loose(String(search)));
  }
  /** Number of times `search` appears. */
  count(search: string): number {
    const hay = this.loose ? loose(this.toString()) : this.toString();
    const needle = this.loose ? loose(String(search)) : String(search);
    if (!needle) return 0;
    return hay.split(needle).length - 1;
  }
  /** Non-empty printed lines, trimmed. */
  lines(): string[] {
    return this.toString()
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  }
}

function errorLine(err: Error): number | null {
  const match = /main\.js:(\d+):\d+/.exec(err.stack ?? "");
  return match ? Number(match[1]) - LINE_OFFSET : null;
}

function toRunError(err: unknown, codeLines: number): RunError {
  if (!(err instanceof Error)) {
    const text = `Uncaught ${inspect(err)}`;
    return { type: "Error", message: text, line: null, traceback: text };
  }
  let line = errorLine(err);
  if (line !== null && (line < 1 || line > codeLines)) line = null;
  return {
    type: err.name,
    message: err.message,
    line,
    traceback: `${err.name}: ${err.message}${line ? `\n    at main.js line ${line}` : ""}`,
  };
}

// A macrotask boundary: every pending promise reaction runs before it fires.
const nextTask = (() => {
  const immediate = (globalThis as { setImmediate?: (fn: () => void) => void }).setImmediate;
  if (immediate) return () => new Promise<void>((resolve) => immediate(resolve));
  if (typeof MessageChannel !== "undefined") {
    const channel = new MessageChannel();
    const queue: (() => void)[] = [];
    channel.port1.onmessage = () => queue.shift()?.();
    return () =>
      new Promise<void>((resolve) => {
        queue.push(resolve);
        channel.port2.postMessage(0);
      });
  }
  return () => new Promise<void>((resolve) => setTimeout(resolve, 0));
})();

interface Timer {
  id: number;
  at: number;
  seq: number;
  fn: () => void;
  interval: number | null;
}

class VirtualClock {
  now = 0;
  private seq = 0;
  private nextId = 1;
  private timers = new Map<number, Timer>();
  fired = 0;

  add(fn: unknown, ms: unknown, args: unknown[], repeat: boolean): number {
    if (typeof fn !== "function") throw new TypeError('The "callback" argument must be of type function.');
    const delay = Math.max(0, Number(ms) || 0);
    const id = this.nextId++;
    this.timers.set(id, {
      id,
      at: this.now + delay,
      seq: this.seq++,
      fn: () => fn(...args),
      interval: repeat ? Math.max(1, delay) : null,
    });
    return id;
  }
  clear(id: unknown) {
    if (typeof id === "number") this.timers.delete(id);
    else if (id && typeof id === "object" && "id" in id) this.timers.delete((id as { id: number }).id);
  }
  /** Pops the next due timer, advancing virtual time. */
  next(): Timer | null {
    let best: Timer | null = null;
    for (const t of this.timers.values()) if (!best || t.at < best.at || (t.at === best.at && t.seq < best.seq)) best = t;
    if (!best) return null;
    this.now = best.at;
    if (best.interval !== null) {
      best.at += best.interval;
      best.seq = this.seq++;
    } else {
      this.timers.delete(best.id);
    }
    return best;
  }
  get pending() {
    return this.timers.size;
  }
}

class SandboxStop extends Error {}

// How many sandboxes are running (a test can re-run the program with run()).
let activeRuns = 0;

export async function runSandbox(request: SandboxRequest): Promise<SandboxResult> {
  const level = ++activeRuns;
  try {
    return await runSandboxAt(level, request);
  } finally {
    activeRuns--;
  }
}

async function runSandboxAt(level: number, request: SandboxRequest): Promise<SandboxResult> {
  const stdinLines = [...(request.stdinLines ?? [])];
  const lenient = !request.strict;
  let stdout = "";
  let captureStack: string[] = [];
  let mainDone = false;
  const clock = new VirtualClock();
  let asyncError: unknown = null;

  const write = (stream: "stdout" | "stderr", args: unknown[]) => {
    const text = formatLog(args) + "\n";
    if (captureStack.length) {
      captureStack[captureStack.length - 1] += text;
      return;
    }
    if (!mainDone && stream === "stdout") stdout += text;
    if (!mainDone) request.onStream?.(stream, text);
  };
  const groupIndent = { n: 0 };
  const indented = (stream: "stdout" | "stderr", args: unknown[]) => {
    if (!groupIndent.n) return write(stream, args);
    const pad = "  ".repeat(groupIndent.n);
    write(stream, [formatLog(args).split("\n").map((l) => pad + l).join("\n")]);
  };
  const counts = new Map<string, number>();
  const timersStart = new Map<string, number>();
  const sandboxConsole = {
    log: (...a: unknown[]) => indented("stdout", a),
    info: (...a: unknown[]) => indented("stdout", a),
    debug: (...a: unknown[]) => indented("stdout", a),
    dir: (v: unknown) => indented("stdout", [inspect(v)]),
    warn: (...a: unknown[]) => indented("stderr", a),
    error: (...a: unknown[]) => indented("stderr", a),
    trace: (...a: unknown[]) => indented("stderr", ["Trace:", ...a]),
    assert: (cond: unknown, ...a: unknown[]) => {
      if (!cond) indented("stderr", ["Assertion failed" + (a.length ? ":" : ""), ...a]);
    },
    group: (...a: unknown[]) => {
      if (a.length) indented("stdout", a);
      groupIndent.n++;
    },
    groupEnd: () => {
      groupIndent.n = Math.max(0, groupIndent.n - 1);
    },
    count: (label = "default") => {
      const n = (counts.get(label) ?? 0) + 1;
      counts.set(label, n);
      indented("stdout", [`${label}: ${n}`]);
    },
    countReset: (label = "default") => counts.delete(label),
    time: (label = "default") => timersStart.set(label, clock.now),
    timeEnd: (label = "default") => {
      const start = timersStart.get(label);
      if (start === undefined) return;
      timersStart.delete(label);
      indented("stdout", [`${label}: ${clock.now - start}ms`]);
    },
    table: (data: unknown) => indented("stdout", [table(data)]),
  };

  const prompt = (text = ""): string | null => {
    if (stdinLines.length) {
      const line = stdinLines.shift()!;
      return line;
    }
    return request.readLine ? request.readLine(String(text)) : null;
  };

  const timerApi = {
    setTimeout: (fn: unknown, ms?: unknown, ...args: unknown[]) => clock.add(fn, ms, args, false),
    setInterval: (fn: unknown, ms?: unknown, ...args: unknown[]) => clock.add(fn, ms, args, true),
    clearTimeout: (id: unknown) => clock.clear(id),
    clearInterval: (id: unknown) => clock.clear(id),
  };

  /** Runs microtasks and simulated timers until `promise` settles. */
  let driving = false;
  const settle = async <T,>(promise: Promise<T>): Promise<T> => {
    // Only the outermost call drives the clock; nested awaits just wait.
    if (driving) return promise;
    driving = true;
    try {
      return await drive(promise);
    } finally {
      driving = false;
    }
  };
  const drive = async <T,>(promise: Promise<T>): Promise<T> => {
    let state = "pending" as "pending" | "ok" | "err";
    let value: T | undefined;
    let reason: unknown;
    promise.then(
      (v) => ((state = "ok"), (value = v)),
      (e) => ((state = "err"), (reason = e)),
    );
    for (;;) {
      await nextTask();
      if (asyncError) {
        const e = asyncError;
        asyncError = null;
        throw e;
      }
      if (state === "ok") return value as T;
      if (state === "err") throw reason;
      const timer = clock.next();
      if (!timer && activeRuns > level) continue;
      if (!timer) throw new Error("Your code is still waiting for something that will never happen (an await or promise that never resolves).");
      if (clock.now > MAX_VIRTUAL_MS || ++clock.fired > MAX_TIMER_CALLBACKS) {
        throw new Error("Timers kept running for over 10 minutes of simulated time. Did you forget clearInterval()?");
      }
      timer.fn();
    }
  };

  /** After the program finishes, lets remaining timers run like Node would. */
  const drainTimers = async () => {
    for (;;) {
      await nextTask();
      if (asyncError) {
        const e = asyncError;
        asyncError = null;
        throw e;
      }
      const timer = clock.next();
      if (!timer) return;
      if (clock.now > MAX_VIRTUAL_MS || ++clock.fired > MAX_TIMER_CALLBACKS) {
        throw new Error("Timers kept running for over 10 minutes of simulated time. Did you forget clearInterval()?");
      }
      timer.fn();
    }
  };

  const tests: { name: string; fn: () => unknown }[] = [];
  const fail = (message: string) => {
    throw new AssertionFailed(message);
  };
  const harness = {
    test: (name: string, fn: () => unknown) => tests.push({ name, fn }),
    assert: (condition: unknown, message = "Not quite right yet.") => {
      if (!condition) fail(message);
    },
    eq: (actual: unknown, expected: unknown, label?: string) => {
      if (!deepEqual(actual, expected)) {
        fail(`${label ? `${label}: e` : "E"}xpected ${inspect(expected)} but got ${inspect(actual)}.`);
      }
    },
    same: (a: unknown, b: unknown) => (lenient ? loose(String(a)) === loose(String(b)) : String(a).trim() === String(b).trim()),
    output: () => new LooseText(stdout, lenient),
    capture: async (fn: () => unknown) => {
      captureStack.push("");
      let text = "";
      try {
        await settle(Promise.resolve().then(fn));
      } finally {
        text = captureStack.pop() ?? "";
      }
      return new LooseText(text, lenient);
    },
    throwsError: async (fn: () => unknown) => {
      try {
        await settle(Promise.resolve().then(fn));
      } catch (err) {
        return err;
      }
      return null;
    },
    /** Runs the whole program again with different prompt() answers and returns what it printed. */
    run: async (answers: unknown[] = []) => {
      const again = await runSandbox({ code: request.code, mode: "run", strict: request.strict, stdinLines: answers.map(String) });
      if (again.error) throw new AssertionFailed(`With input ${inspect(answers)} your program crashed: ${again.error.type}: ${again.error.message}`);
      return new LooseText(again.stdout, lenient);
    },
    source: stripComments(request.sourceText ?? request.code, "javascript"),
    rawSource: request.sourceText ?? request.code,
    settle,
    clock: () => clock.now,
  };

  const testWrapper =
    request.mode === "grade" && request.testCode
      ? `\n;__redline_register__(async ({ test, assert, eq, same, output, capture, throwsError, run, source, rawSource, settle, clock }) => {\n${request.testCode}\n});`
      : "";
  const body = `"use strict";\n${request.code}${testWrapper}\n//# sourceURL=main.js`;
  const codeLines = request.code.split("\n").length;

  // Swap the sandbox APIs onto the global object for the duration of the run, so the
  // learner can still declare their own variables called prompt, output and so on.
  const g = globalThis as Record<string, unknown>;
  const overrides: Record<string, unknown> = {
    console: sandboxConsole,
    prompt,
    ...timerApi,
    __redline_register__: (fn: (h: typeof harness) => unknown) => fn(harness),
  };
  const saved: Record<string, PropertyDescriptor | undefined> = {};
  for (const key of Object.keys(overrides)) {
    saved[key] = Object.getOwnPropertyDescriptor(g, key);
    Object.defineProperty(g, key, { value: overrides[key], configurable: true, writable: true, enumerable: false });
  }
  const onUnhandled = (event: { reason?: unknown; preventDefault?: () => void }) => {
    asyncError ??= event.reason ?? new Error("Unhandled promise rejection");
    event.preventDefault?.();
  };
  const hasWindowEvents = typeof (g as { addEventListener?: unknown }).addEventListener === "function";
  if (hasWindowEvents) (g as unknown as EventTarget).addEventListener("unhandledrejection", onUnhandled as EventListener);
  const nodeProcess = (g as { process?: { on?: (e: string, f: (r: unknown) => void) => void; off?: (e: string, f: (r: unknown) => void) => void } }).process;
  const nodeHandler = (reason: unknown) => onUnhandled({ reason });
  nodeProcess?.on?.("unhandledRejection", nodeHandler);

  let error: RunError | null = null;
  const results: TestResult[] = [];
  try {
    let program: () => Promise<unknown>;
    try {
      program = new AsyncFunction(body);
    } catch (err) {
      const e = err as Error;
      error = {
        type: e.name,
        message: e.message,
        line: null,
        traceback: `${e.name}: ${e.message}`,
      };
      return { error, stdout, tests: [] };
    }
    try {
      await settle(program());
      if (request.mode === "run") await drainTimers();
    } catch (err) {
      if (!(err instanceof SandboxStop)) error = toRunError(err, codeLines);
    }
    mainDone = true;

    if (!error && request.mode === "grade") {
      for (const t of tests) {
        try {
          await settle(Promise.resolve().then(t.fn));
          results.push({ name: t.name, passed: true, message: "" });
        } catch (err) {
          const message =
            err instanceof AssertionFailed ? err.message : err instanceof Error ? `${err.name}: ${err.message}` : String(err);
          results.push({ name: t.name, passed: false, message });
        }
      }
    }
  } finally {
    for (const key of Object.keys(overrides)) {
      const desc = saved[key];
      if (desc) Object.defineProperty(g, key, desc);
      else delete g[key];
    }
    if (hasWindowEvents) (g as unknown as EventTarget).removeEventListener("unhandledrejection", onUnhandled as EventListener);
    nodeProcess?.off?.("unhandledRejection", nodeHandler);
  }
  return { error, stdout, tests: results };
}

class AssertionFailed extends Error {}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !deepEqual(v, b.get(k))) return false;
    return true;
  }
  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  const ka = Object.keys(a as object);
  const kb = Object.keys(b as object);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  return true;
}

function table(data: unknown): string {
  if (data === null || typeof data !== "object") return formatLog([data]);
  const rows = Object.entries(data as Record<string, unknown>);
  const columns: string[] = [];
  let hasValues = false;
  for (const [, row] of rows) {
    if (row !== null && typeof row === "object") {
      for (const key of Object.keys(row)) if (!columns.includes(key)) columns.push(key);
    } else hasValues = true;
  }
  const header = ["(index)", ...columns, ...(hasValues ? ["Values"] : [])];
  const body = rows.map(([key, row]) => {
    const cells = [key];
    for (const c of columns) cells.push(row !== null && typeof row === "object" && c in row ? inspect((row as Record<string, unknown>)[c]) : "");
    if (hasValues) cells.push(row !== null && typeof row === "object" ? "" : inspect(row));
    return cells;
  });
  const widths = header.map((h, i) => Math.max(h.length, ...body.map((r) => r[i].length)) + 2);
  const center = (s: string, w: number) => {
    const left = Math.floor((w - s.length) / 2);
    return " ".repeat(left) + s + " ".repeat(w - s.length - left);
  };
  const line = (l: string, m: string, r: string) => l + widths.map((w) => "─".repeat(w)).join(m) + r;
  return [
    line("┌", "┬", "┐"),
    "│" + header.map((h, i) => center(h, widths[i])).join("│") + "│",
    line("├", "┼", "┤"),
    ...body.map((r) => "│" + r.map((c, i) => center(c, widths[i])).join("│") + "│"),
    line("└", "┴", "┘"),
  ].join("\n");
}
