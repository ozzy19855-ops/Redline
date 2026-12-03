/// <reference lib="webworker" />
import { INPUT_EOF, INPUT_HEADER_BYTES, type FromWorker, type ToWorker } from "../runners/types";
import { runCpp, type CppToolchain } from "./cppCore";
import { loadCppToolchain } from "./cppToolchain";

declare const self: DedicatedWorkerGlobalScope;

const post = (msg: FromWorker) => self.postMessage(msg);
let inputState: Int32Array | null = null;
let inputBytes: Uint8Array | null = null;
let toolchain: Promise<CppToolchain> | null = null;

async function exec(msg: Extract<ToWorker, { type: "exec" }>) {
  const id = msg.id;
  let tc: CppToolchain;
  try {
    tc = await toolchain!;
  } catch {
    return; // the status error already ended this run
  }
  const result = await runCpp(tc, {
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
    // The time limit covers running the program, not compiling it.
    onCompiled: () => post({ type: "started", id }),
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
    toolchain = loadCppToolchain((detail) => post({ type: "status", status: "loading", detail }));
    toolchain.then(
      () => post({ type: "status", status: "ready" }),
      (err) => post({ type: "status", status: "error", detail: err instanceof Error ? err.message : String(err) }),
    );
  } else {
    queue = queue.then(() => exec(msg));
  }
};
