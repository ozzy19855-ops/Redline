/// <reference lib="webworker" />
import initSqlJs, { type SqlJsStatic } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import type { FromWorker, ToWorker } from "../runners/types";
import { runSql } from "./sqlCore";

declare const self: DedicatedWorkerGlobalScope;

const post = (msg: FromWorker) => self.postMessage(msg);
let engine: Promise<SqlJsStatic> | null = null;
const loadEngine = () => (engine ??= initSqlJs({ locateFile: () => wasmUrl }));

async function exec(msg: Extract<ToWorker, { type: "exec" }>) {
  const id = msg.id;
  const SQL = await loadEngine();
  post({ type: "started", id });
  const result = runSql(SQL, {
    code: msg.code,
    mode: msg.mode,
    setup: msg.setup || undefined,
    testCode: msg.testCode,
    onStream: (stream, text) => post({ type: "stream", id, stream, text }),
  });
  post({ type: "done", id, error: result.error, stdout: result.stdout, tests: result.tests });
}

let queue = Promise.resolve();

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type === "init") {
    post({ type: "status", status: "loading", detail: "Loading SQLite…" });
    loadEngine().then(
      () => post({ type: "status", status: "ready" }),
      (err) => post({ type: "status", status: "error", detail: String(err) }),
    );
  } else {
    queue = queue.then(() => exec(msg));
  }
};
