import { HtmlPreviewRunner } from "./htmlPreviewRunner";
import type { Runner } from "./types";
import { WorkerRunner } from "./workerRunner";

export type RunnerType = "pyodide" | "js-sandbox" | "html-preview" | "luau" | "cpp" | "rust" | "typescript" | "sql";

const factories: Record<RunnerType, () => Runner> = {
  pyodide: () =>
    new WorkerRunner(
      () => new Worker(new URL("../workers/pythonRunner.worker.ts", import.meta.url), { type: "module", name: "python" }),
    ),
  "js-sandbox": () =>
    new WorkerRunner(
      () => new Worker(new URL("../workers/jsRunner.worker.ts", import.meta.url), { type: "module", name: "javascript" }),
    ),
  "html-preview": () => new HtmlPreviewRunner(),
  luau: () =>
    new WorkerRunner(
      () => new Worker(new URL("../workers/luauRunner.worker.ts", import.meta.url), { type: "module", name: "luau" }),
    ),
  cpp: () =>
    new WorkerRunner(
      () => new Worker(new URL("../workers/cppRunner.worker.ts", import.meta.url), { type: "module", name: "cpp" }),
    ),
  sql: () =>
    new WorkerRunner(() => new Worker(new URL("../workers/sqlRunner.worker.ts", import.meta.url), { type: "module", name: "sql" })),
  typescript: () =>
    new WorkerRunner(
      () => new Worker(new URL("../workers/tsRunner.worker.ts", import.meta.url), { type: "module", name: "typescript" }),
    ),
  rust: () =>
    new WorkerRunner(
      () => new Worker(new URL("../workers/rustRunner.worker.ts", import.meta.url), { type: "module", name: "rust" }),
    ),
};

const instances = new Map<RunnerType, Runner>();

export function getRunner(type: RunnerType): Runner {
  let runner = instances.get(type);
  if (!runner) {
    runner = factories[type]();
    instances.set(type, runner);
  }
  return runner;
}

export * from "./types";
