import { buildGradingDocument, buildPreviewDocument, HTML_SANDBOX, type HtmlGradeMessage, type HtmlLogMessage } from "./htmlHarness";
import type { ExecRequest, ExecResult, Runner, RunnerStatus } from "./types";

const GRADE_TIMEOUT_MS = 5000;

const newToken = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Renders learner pages in a sandboxed frame and grades them with checks that run inside the page. */
export class HtmlPreviewRunner implements Runner {
  readonly interactiveInput = false;
  readonly hasPreview = true;
  private previewToken = "";
  private onOutput: ExecRequest["onOutput"] | null = null;
  private cancelGrade: (() => void) | null = null;

  constructor() {
    window.addEventListener("message", (event: MessageEvent) => {
      const data = event.data as HtmlLogMessage | undefined;
      if (data?.source === "redline-log" && data.token === this.previewToken) this.onOutput?.(data.stream, data.text);
    });
  }

  status(): RunnerStatus {
    return "ready";
  }

  subscribe() {
    return () => {};
  }

  warmUp() {}

  stop() {
    this.cancelGrade?.();
  }

  dispose() {
    this.stop();
  }

  async exec(request: ExecRequest): Promise<ExecResult> {
    const started = performance.now();
    this.previewToken = newToken();
    this.onOutput = request.onOutput;
    request.onPreview?.(buildPreviewDocument(request.code, this.previewToken));
    if (request.mode === "run") {
      return { error: null, stdout: "", tests: [], timedOut: false, durationMs: Math.round(performance.now() - started) };
    }

    const token = newToken();
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", HTML_SANDBOX);
    frame.setAttribute("aria-hidden", "true");
    // On screen but invisible: browsers pause some work in off-screen frames.
    frame.style.cssText = "position:fixed;left:0;top:0;width:1024px;height:768px;border:0;opacity:0;pointer-events:none;z-index:-1";

    const outcome = await new Promise<HtmlGradeMessage | "timeout" | "stopped">((resolve) => {
      const onMessage = (event: MessageEvent) => {
        const data = event.data as HtmlGradeMessage | { source: "redline-resize"; token: string; width: number; height: number } | undefined;
        if (data?.token !== token) return;
        if (data.source === "redline-grade") done(data);
        else if (data.source === "redline-resize") {
          frame.style.width = `${data.width}px`;
          frame.style.height = `${data.height}px`;
          requestAnimationFrame(() => frame.contentWindow?.postMessage({ source: "redline-resized", token }, "*"));
        }
      };
      const timer = window.setTimeout(() => done("timeout"), GRADE_TIMEOUT_MS);
      const done = (value: HtmlGradeMessage | "timeout" | "stopped") => {
        window.clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        this.cancelGrade = null;
        frame.remove();
        resolve(value);
      };
      this.cancelGrade = () => done("stopped");
      window.addEventListener("message", onMessage);
      document.body.append(frame);
      frame.srcdoc = buildGradingDocument(request.code, request.testCode ?? "", token);
    });

    const durationMs = Math.round(performance.now() - started);
    if (outcome === "stopped") {
      return { error: { type: "Stopped", message: "Stopped", line: null, traceback: "Stopped" }, stdout: "", tests: [], timedOut: false, durationMs };
    }
    if (outcome === "timeout") {
      const message = "Your page took too long to load or got stuck in a loop.";
      return { error: { type: "Timeout", message, line: null, traceback: message }, stdout: "", tests: [], timedOut: true, durationMs };
    }
    if (outcome.error) {
      return { error: { type: "CheckError", message: outcome.error, line: null, traceback: outcome.error }, stdout: outcome.logs, tests: [], timedOut: false, durationMs };
    }
    return { error: null, stdout: outcome.logs, tests: outcome.tests, timedOut: false, durationMs };
  }
}
