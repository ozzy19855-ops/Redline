export type StreamName = "stdout" | "stderr";

export interface RunError {
  type: string;
  message: string;
  line: number | null;
  traceback: string;
}

export interface TestResult {
  name: string;
  passed: boolean;
  message: string;
  /** Extra info shown on a passed check, such as the exact example output. */
  note?: string;
}

export interface ExecResult {
  error: RunError | null;
  stdout: string;
  tests: TestResult[];
  timedOut: boolean;
  durationMs: number;
}

export interface ExecRequest {
  code: string;
  mode: "run" | "grade";
  testCode?: string;
  /** Hidden code run before the learner's, such as the tables for a SQL lesson. */
  setup?: string;
  /** Exact text comparisons instead of forgiving case and minor punctuation. */
  strict?: boolean;
  stdinLines: string[];
  onOutput: (stream: StreamName, text: string) => void;
  /** Resolve with the line the learner typed, or null for end-of-input. */
  onInput: (prompt: string) => Promise<string | null>;
  /** Called by visual runners with a document to display. */
  onPreview?: (html: string) => void;
}

export type RunnerStatus = "idle" | "loading" | "ready" | "running" | "error";

export interface Runner {
  readonly interactiveInput: boolean;
  readonly hasPreview: boolean;
  status(): RunnerStatus;
  subscribe(listener: (status: RunnerStatus, detail?: string) => void): () => void;
  warmUp(): void;
  exec(request: ExecRequest): Promise<ExecResult>;
  stop(): void;
  dispose(): void;
}

export const TIMEOUT_MS = 3000;

/* Worker protocol (shared by Pyodide and JS workers) */
export type ToWorker =
  | { type: "init"; baseUrl: string; inputBuffer: SharedArrayBuffer | null }
  | { type: "exec"; id: number; mode: "run" | "grade"; code: string; testCode: string; setup: string; stdinLines: string[]; strict: boolean };

export type FromWorker =
  | { type: "status"; status: "loading" | "ready" | "error"; detail?: string }
  | { type: "started"; id: number }
  | { type: "stream"; id: number; stream: StreamName; text: string }
  | { type: "input"; id: number; prompt: string }
  | { type: "done"; id: number; error: RunError | null; stdout: string; tests: TestResult[] };

/* Input bridge layout: Int32 [state, byteLength] followed by UTF-8 bytes. */
export const INPUT_HEADER_BYTES = 8;
export const INPUT_BUFFER_BYTES = 64 * 1024;
export const INPUT_EOF = -1;
