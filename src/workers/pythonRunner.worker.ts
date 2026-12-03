/// <reference lib="webworker" />
import { loadPyodide, version as pyodideVersion, type PyodideAPI } from "pyodide";
import harnessSource from "./harness.py?raw";
import { installAssetCache } from "./assetCache";
import {
  INPUT_EOF,
  INPUT_HEADER_BYTES,
  type FromWorker,
  type RunError,
  type StreamName,
  type TestResult,
  type ToWorker,
} from "../runners/types";

declare const self: DedicatedWorkerGlobalScope;

interface PyProxyLike {
  toJs(options: { dict_converter: typeof Object.fromEntries }): unknown;
  destroy(): void;
}

interface HarnessResult {
  error: RunError | null;
  stdout?: string;
  tests?: TestResult[];
}

const post = (msg: FromWorker) => self.postMessage(msg);

let ready: Promise<PyodideAPI> | null = null;
let inputState: Int32Array | null = null;
let inputBytes: Uint8Array | null = null;
let activeId = 0;
let pendingStdin: string[] = [];

const MAX_OUTPUT = 2 * 1024 * 1024;
const POST_INTERVAL_MS = 40;

/** Collects interpreter output into lines and posts it in small batches so tight print loops can't flood the UI. */
class LineStream {
  private decoder = new TextDecoder();
  private partial = "";
  private pending = "";
  private lastPost = 0;
  private posted = 0;

  constructor(private readonly name: StreamName) {}

  reset() {
    this.partial = this.pending = "";
    this.posted = 0;
  }

  write(bytes: Uint8Array) {
    this.partial += this.decoder.decode(bytes, { stream: true });
    const cut = this.partial.lastIndexOf("\n");
    if (cut !== -1) {
      this.pending += this.partial.slice(0, cut + 1);
      this.partial = this.partial.slice(cut + 1);
    }
    if (this.pending && (performance.now() - this.lastPost > POST_INTERVAL_MS || this.pending.length > 16384)) {
      this.postPending();
    }
    return bytes.length;
  }

  private postPending() {
    if (!this.pending) return;
    if (this.posted < MAX_OUTPUT) {
      let text = this.pending;
      this.posted += text.length;
      if (this.posted >= MAX_OUTPUT) text += "\n[output truncated — too much printing]\n";
      post({ type: "stream", id: activeId, stream: this.name, text });
    }
    this.pending = "";
    this.lastPost = performance.now();
  }

  /** Posts finished lines and returns any text written without a newline (an input() prompt). */
  takePartial() {
    this.postPending();
    const text = this.partial;
    this.partial = "";
    return text;
  }

  flush() {
    const rest = this.takePartial();
    this.pending += rest;
    this.postPending();
  }
}

const stdout = new LineStream("stdout");
const stderr = new LineStream("stderr");

function readInteractiveLine(): string | null {
  if (!inputState || !inputBytes) return null;
  stderr.flush();
  const prompt = stdout.takePartial();
  Atomics.store(inputState, 0, 0);
  post({ type: "input", id: activeId, prompt });
  Atomics.wait(inputState, 0, 0);
  const length = Atomics.load(inputState, 1);
  if (length === INPUT_EOF) return null;
  return new TextDecoder().decode(inputBytes.slice(0, length));
}

function nextStdinLine(): string | null {
  if (pendingStdin.length) {
    const line = pendingStdin.shift()!;
    const prompt = stdout.takePartial();
    if (prompt) post({ type: "stream", id: activeId, stream: "stdout", text: prompt });
    post({ type: "stream", id: activeId, stream: "stdout", text: `${line}\n` });
    return line;
  }
  return readInteractiveLine();
}

async function boot(baseUrl: string): Promise<PyodideAPI> {
  post({ type: "status", status: "loading" });
  const indexURL = new URL("pyodide/", baseUrl).href;
  await installAssetCache(indexURL, pyodideVersion);
  const py = await loadPyodide({
    indexURL,
    packageBaseUrl: indexURL,
    env: { PYTHONDONTWRITEBYTECODE: "1" },
  });
  py.setStdout({ write: (b: Uint8Array) => stdout.write(b) });
  py.setStderr({ write: (b: Uint8Array) => stderr.write(b) });
  py.setStdin({ error: true });
  py.FS.writeFile("/home/pyodide/redline_harness.py", harnessSource);
  py.runPython("import sys; sys.path.insert(0, '/home/pyodide'); import redline_harness");
  const harness = py.pyimport("redline_harness") as unknown as { install_stdin(fetch: () => string | null): void };
  harness.install_stdin(nextStdinLine);
  post({ type: "status", status: "ready" });
  return py;
}

async function exec(msg: Extract<ToWorker, { type: "exec" }>) {
  const py = await ready!;
  activeId = msg.id;
  pendingStdin = [...msg.stdinLines];
  stdout.reset();
  stderr.reset();
  const harness = py.pyimport("redline_harness") as unknown as {
    run(code: string): PyProxyLike;
    grade(code: string, tests: string, strict: boolean): PyProxyLike;
  };

  post({ type: "started", id: msg.id });
  const proxy = msg.mode === "grade" ? harness.grade(msg.code, msg.testCode, msg.strict) : harness.run(msg.code);
  const result = proxy.toJs({ dict_converter: Object.fromEntries }) as HarnessResult;
  proxy.destroy();
  stdout.flush();
  stderr.flush();

  post({
    type: "done",
    id: msg.id,
    error: result.error ?? null,
    stdout: result.stdout ?? "",
    tests: result.tests ?? [],
  });
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type === "init") {
    if (msg.inputBuffer) {
      inputState = new Int32Array(msg.inputBuffer, 0, 2);
      inputBytes = new Uint8Array(msg.inputBuffer, INPUT_HEADER_BYTES);
    }
    ready = boot(msg.baseUrl);
    ready.catch((err: unknown) => post({ type: "status", status: "error", detail: String(err) }));
  } else if (msg.type === "exec") {
    exec(msg).catch((err: unknown) =>
      post({
        type: "done",
        id: msg.id,
        error: { type: "InternalError", message: String(err), line: null, traceback: String(err) },
        stdout: "",
        tests: [],
      }),
    );
  }
};
