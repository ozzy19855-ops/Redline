/// <reference lib="webworker" />
import { INPUT_EOF, INPUT_HEADER_BYTES, type FromWorker, type ToWorker } from "../runners/types";
import { runTypeScript, TypeScriptChecker } from "./tsCore";

let checker: Promise<TypeScriptChecker> | null = null;
const loadChecker = () =>
  (checker ??= Promise.all([import("typescript"), import("../vendor/tsLib")]).then(
    ([api, lib]) => new TypeScriptChecker((api as { default?: typeof import("typescript") }).default ?? api, lib.TS_LIB),
  ));

declare const self: DedicatedWorkerGlobalScope;

const post = (msg: FromWorker) => self.postMessage(msg);
let inputState: Int32Array | null = null;
let inputBytes: Uint8Array | null = null;

async function exec(msg: Extract<ToWorker, { type: "exec" }>) {
  const id = msg.id;
  const tsc = await loadChecker();
  post({ type: "started", id });
  const result = await runTypeScript(tsc, {
    code: msg.code,
    mode: msg.mode,
    testCode: msg.testCode,
    strict: msg.strict,
    stdinLines: msg.stdinLines,
    readLine: (prompt) => {
      if (!inputState || !inputBytes) return null;
      Atomics.store(inputState, 0, 0);
      post({ type: "input", id, prompt });
      Atomics.wait(inputState, 0, 0);
      const length = Atomics.load(inputState, 1);
      return length === INPUT_EOF ? null : new TextDecoder().decode(inputBytes.slice(0, length));
    },
    onStream: (stream, text) => post({ type: "stream", id, stream, text }),
  });
  post({ type: "done", id, error: result.error, stdout: result.stdout, tests: result.tests });
}

let queue = Promise.resolve();

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type === "init") {
    if (msg.inputBuffer) {
      inputState = new Int32Array(msg.inputBuffer, 0, 2);
      inputBytes = new Uint8Array(msg.inputBuffer, INPUT_HEADER_BYTES);
    }
    post({ type: "status", status: "loading", detail: "Loading the TypeScript compiler…" });
    loadChecker().then(
      () => post({ type: "status", status: "ready" }),
      (err) => post({ type: "status", status: "error", detail: String(err) }),
    );
  } else {
    queue = queue.then(() => exec(msg));
  }
};
