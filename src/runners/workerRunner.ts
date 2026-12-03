import {
  INPUT_BUFFER_BYTES,
  INPUT_EOF,
  INPUT_HEADER_BYTES,
  TIMEOUT_MS,
  type ExecRequest,
  type ExecResult,
  type FromWorker,
  type Runner,
  type RunnerStatus,
  type ToWorker,
} from "./types";

interface ActiveExec {
  id: number;
  request: ExecRequest;
  resolve: (result: ExecResult) => void;
  stdout: string;
  remainingMs: number;
  clockStartedAt: number | null;
  timer: number | null;
  elapsedMs: number;
}

const encoder = new TextEncoder();

/**
 * Drives a code-execution worker: enforces the time budget, bridges input(),
 * and replaces the worker whenever it has to be killed.
 */
export class WorkerRunner implements Runner {
  readonly hasPreview = false;
  readonly interactiveInput =
    typeof SharedArrayBuffer !== "undefined" && globalThis.crossOriginIsolated === true;

  private worker: Worker | null = null;
  private inputBuffer: SharedArrayBuffer | null = null;
  private current: RunnerStatus = "idle";
  private listeners = new Set<(status: RunnerStatus, detail?: string) => void>();
  private active: ActiveExec | null = null;
  private nextId = 1;

  constructor(
    private readonly createWorker: () => Worker,
    private readonly timeoutMs = TIMEOUT_MS,
  ) {}

  status() {
    return this.current;
  }

  subscribe(listener: (status: RunnerStatus, detail?: string) => void) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  warmUp() {
    if (!this.worker) this.spawn();
  }

  exec(request: ExecRequest): Promise<ExecResult> {
    if (this.active) this.stop();
    this.warmUp();
    return new Promise((resolve) => {
      const id = this.nextId++;
      this.active = {
        id,
        request,
        resolve,
        stdout: "",
        remainingMs: this.timeoutMs,
        clockStartedAt: null,
        timer: null,
        elapsedMs: 0,
      };
      this.setStatus("running");
      this.send({
        type: "exec",
        id,
        mode: request.mode,
        code: request.code,
        testCode: request.testCode ?? "",
        setup: request.setup ?? "",
        stdinLines: request.stdinLines,
        strict: request.strict ?? false,
      });
    });
  }

  stop() {
    if (!this.active) return;
    this.finishWithError("Stopped", "Execution stopped.", false);
    this.restart();
  }

  dispose() {
    this.stop();
    this.worker?.terminate();
    this.worker = null;
    this.listeners.clear();
  }

  private spawn() {
    this.inputBuffer = this.interactiveInput
      ? new SharedArrayBuffer(INPUT_HEADER_BYTES + INPUT_BUFFER_BYTES)
      : null;
    const worker = this.createWorker();
    worker.onmessage = (e: MessageEvent<FromWorker>) => this.handle(e.data);
    worker.onerror = (e) => {
      e.preventDefault();
      this.finishWithError("RuntimeError", e.message || "The code runner crashed.", false);
      this.worker?.terminate();
      this.worker = null;
      this.setStatus("error", e.message);
    };
    this.worker = worker;
    this.setStatus("loading");
    this.send({ type: "init", baseUrl: new URL(import.meta.env.BASE_URL, location.href).href, inputBuffer: this.inputBuffer });
  }

  private restart() {
    this.worker?.terminate();
    this.worker = null;
    this.spawn();
  }

  private send(msg: ToWorker) {
    this.worker?.postMessage(msg);
  }

  private setStatus(status: RunnerStatus, detail?: string) {
    this.current = status;
    for (const l of this.listeners) l(status, detail);
  }

  private handle(msg: FromWorker) {
    if (msg.type === "status") {
      if (msg.status === "ready" && this.active) return;
      if (msg.status === "error") {
        this.finishWithError("RuntimeError", `The runtime failed to start: ${msg.detail ?? "unknown error"}`, false);
        this.worker?.terminate();
        this.worker = null;
      }
      this.setStatus(msg.status, msg.detail);
      return;
    }
    const active = this.active;
    if (!active || msg.id !== active.id) return;

    switch (msg.type) {
      case "started":
        this.startClock();
        break;
      case "stream":
        if (msg.stream === "stdout") active.stdout += msg.text;
        active.request.onOutput(msg.stream, msg.text);
        break;
      case "input":
        this.pauseClock();
        if (msg.prompt) {
          active.stdout += msg.prompt;
          active.request.onOutput("stdout", msg.prompt);
        }
        active.request.onInput(msg.prompt).then((line) => this.answerInput(active.id, line));
        break;
      case "done":
        this.pauseClock();
        this.active = null;
        this.setStatus("ready");
        active.resolve({
          error: msg.error,
          stdout: msg.stdout || active.stdout,
          tests: msg.tests,
          timedOut: false,
          durationMs: Math.round(active.elapsedMs),
        });
        break;
    }
  }

  private answerInput(id: number, line: string | null) {
    if (!this.active || this.active.id !== id || !this.inputBuffer) return;
    const state = new Int32Array(this.inputBuffer, 0, 2);
    if (line === null) {
      Atomics.store(state, 1, INPUT_EOF);
    } else {
      const bytes = encoder.encode(line).slice(0, INPUT_BUFFER_BYTES);
      new Uint8Array(this.inputBuffer, INPUT_HEADER_BYTES).set(bytes);
      Atomics.store(state, 1, bytes.length);
      this.active.stdout += `${line}\n`;
      this.active.request.onOutput("stdout", `${line}\n`);
    }
    this.startClock();
    Atomics.store(state, 0, 1);
    Atomics.notify(state, 0);
  }

  private startClock() {
    const active = this.active;
    if (!active) return;
    active.clockStartedAt = performance.now();
    active.timer = window.setTimeout(() => this.onTimeout(), active.remainingMs);
  }

  private pauseClock() {
    const active = this.active;
    if (!active || active.clockStartedAt === null) return;
    const spent = performance.now() - active.clockStartedAt;
    active.elapsedMs += spent;
    active.remainingMs = Math.max(0, active.remainingMs - spent);
    active.clockStartedAt = null;
    if (active.timer !== null) window.clearTimeout(active.timer);
    active.timer = null;
  }

  private onTimeout() {
    const seconds = (this.timeoutMs / 1000).toFixed(0);
    this.finishWithError(
      "TimeoutError",
      `Your code ran for more than ${seconds} seconds and was stopped. Check for a loop that never ends, such as \`while True:\` without a \`break\`.`,
      true,
    );
    this.restart();
  }

  private finishWithError(type: string, message: string, timedOut: boolean) {
    const active = this.active;
    if (!active) return;
    this.pauseClock();
    this.active = null;
    active.resolve({
      error: { type, message, line: null, traceback: `${type}: ${message}` },
      stdout: active.stdout,
      tests: [],
      timedOut,
      durationMs: Math.round(active.elapsedMs),
    });
  }
}
