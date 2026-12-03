/// <reference lib="webworker" />
import type { FromWorker, ToWorker } from "../runners/types";
import { runRust, type RustExecution } from "./rustCore";

declare const self: DedicatedWorkerGlobalScope;

const post = (msg: FromWorker) => self.postMessage(msg);
const PLAYGROUND = "https://play.rust-lang.org/execute";
const LEGACY = "https://play.rust-lang.org/evaluate.json";
const OFFLINE = "Rust code runs on the official Rust Playground (play.rust-lang.org), so it needs an internet connection. Check you're online and try again.";

async function postJson(url: string, body: unknown, signal: AbortSignal): Promise<Response> {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
}

function classify(success: boolean, stdout: string, stderr: string, exitDetail = ""): RustExecution {
  const compiled = success || /Running `/.test(stderr) || !/^error(\[E\d+\])?:/m.test(stderr);
  const timedOut = !success && /time|killed/i.test(exitDetail);
  return { compiled, stdout, stderr, timedOut };
}

async function execute(code: string): Promise<RustExecution> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    let response: Response;
    try {
      response = await postJson(PLAYGROUND, { channel: "stable", mode: "debug", edition: "2021", crateType: "bin", tests: false, backtrace: false, code }, controller.signal);
    } catch {
      if (controller.signal.aborted) throw new Error("The Rust Playground didn't respond in time. Try again in a moment.");
      // Fall back to the older endpoint that documentation sites use.
      let legacy: Response;
      try {
        legacy = await postJson(LEGACY, { version: "stable", optimize: "0", edition: "2021", code }, controller.signal);
      } catch {
        throw new Error(controller.signal.aborted ? "The Rust Playground didn't respond in time. Try again in a moment." : OFFLINE);
      }
      const body = (await legacy.json().catch(() => ({}))) as { result?: string; error?: string | null };
      if (!legacy.ok) throw new Error(`The Rust Playground couldn't run the code (HTTP ${legacy.status}). Try again in a moment.`);
      return body.error ? classify(false, body.result ?? "", body.error) : classify(true, body.result ?? "", "");
    }
    const body = (await response.json().catch(() => ({}))) as { success?: boolean; stdout?: string; stderr?: string; error?: string; exitDetail?: string };
    if (!response.ok || typeof body.stdout !== "string") {
      const reason = body.error ?? `HTTP ${response.status}`;
      if (/time/i.test(reason)) return { compiled: true, stdout: body.stdout ?? "", stderr: "", timedOut: true };
      throw new Error(`The Rust Playground couldn't run the code (${reason}). Try again in a moment.`);
    }
    return classify(Boolean(body.success), body.stdout, body.stderr ?? "", body.exitDetail);
  } finally {
    clearTimeout(timer);
  }
}

let queue = Promise.resolve();

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const msg = event.data;
  if (msg.type === "init") {
    post({ type: "status", status: "ready" });
    return;
  }
  queue = queue.then(async () => {
    try {
      const result = await runRust(execute, {
        code: msg.code,
        mode: msg.mode,
        testCode: msg.testCode,
        strict: msg.strict,
        onStream: (stream, text) => post({ type: "stream", id: msg.id, stream, text }),
      });
      post({ type: "done", id: msg.id, error: result.error, stdout: result.stdout, tests: result.tests });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      post({ type: "done", id: msg.id, error: { type: "NetworkError", message, line: null, traceback: message }, stdout: "", tests: [] });
    }
  });
};
