import { useCallback, useEffect, useRef, useState } from "react";
import { getRunner, type ExecResult, type RunnerStatus, type RunnerType, type TestResult } from "../runners";
import type { LessonValidation } from "../courses";
import { checkForbidden, checkStdout } from "../grading/checks";

export type LineKind = "out" | "err" | "echo" | "info" | "error" | "trace";

export interface ConsoleLine {
  id: number;
  kind: LineKind;
  text: string;
}

export interface GradeReport {
  passed: boolean;
  results: TestResult[];
  error: ExecResult["error"];
  timedOut: boolean;
}

interface PendingInput {
  prompt: string;
  resolve: (line: string | null) => void;
}

const MAX_LINES = 1500;
let lineId = 0;

export function useExecution(runnerType: RunnerType, language: string) {
  const runner = getRunner(runnerType);
  const [status, setStatus] = useState<RunnerStatus>(runner.status());
  const [statusDetail, setStatusDetail] = useState<string | null>(null);
  const [lines, setLines] = useState<ConsoleLine[]>([]);
  const [pendingInput, setPendingInput] = useState<PendingInput | null>(null);
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [report, setReport] = useState<GradeReport | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [stdinText, setStdinText] = useState("");
  const busy = useRef(false);
  const pendingRef = useRef<PendingInput | null>(null);

  useEffect(() => {
    setStatus(runner.status());
    const off = runner.subscribe((s, detail) => {
      setStatus(s);
      setStatusDetail(s === "loading" || s === "error" ? (detail ?? null) : null);
    });
    runner.warmUp();
    return off;
  }, [runner]);

  const append = useCallback((kind: LineKind, text: string) => {
    setLines((prev) => {
      const last = prev[prev.length - 1];
      let next: ConsoleLine[];
      if (last && last.kind === kind && (kind === "out" || kind === "err")) {
        next = [...prev.slice(0, -1), { ...last, text: last.text + text }];
      } else {
        next = [...prev, { id: ++lineId, kind, text }];
      }
      return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next;
    });
  }, []);

  const clear = useCallback(() => {
    setLines([]);
    setReport(null);
    setErrorLine(null);
  }, []);

  const execute = useCallback(
    async (code: string, mode: "run" | "grade", validation?: LessonValidation) => {
      if (busy.current) runner.stop();
      busy.current = true;
      setLines([]);
      setReport(null);
      setErrorLine(null);
      const seeded =
        mode === "grade" ? (validation?.stdin ?? []) : stdinText ? stdinText.replace(/\n$/, "").split("\n") : [];

      const result = await runner.exec({
        code,
        mode,
        testCode: validation?.testCode,
        setup: validation?.setup,
        strict: validation?.strictOutput,
        stdinLines: seeded,
        onOutput: (stream, text) => append(stream === "stdout" ? "out" : "err", text),
        onInput: (prompt) =>
          new Promise((resolve) => {
            pendingRef.current = { prompt, resolve };
            setPendingInput(pendingRef.current);
          }),
        onPreview: setPreview,
      });
      busy.current = false;
      pendingRef.current = null;
      setPendingInput(null);

      if (result.error) {
        const e = result.error;
        if (e.type === "Stopped") {
          append("info", "Stopped.\n");
        } else {
          append("trace", e.traceback.endsWith("\n") ? e.traceback : `${e.traceback}\n`);
          if (e.type === "EOFError" && !runner.interactiveInput && mode === "run") {
            append("info", "Your program asked for input. Add lines in the Program input box, one per input() call.\n");
          }
        }
        setErrorLine(e.line);
      } else if (mode === "run") {
        append("info", `Finished in ${result.durationMs} ms\n`);
      }
      return result;
    },
    [runner, append, stdinText],
  );

  const run = useCallback(
    (code: string, validation?: LessonValidation) => execute(code, "run", validation && { setup: validation.setup }),
    [execute],
  );

  const grade = useCallback(
    async (code: string, validation: LessonValidation): Promise<GradeReport> => {
      const forbidden = checkForbidden(code, language, validation.forbiddenPatterns);
      const result = await execute(code, "grade", validation);
      const results: TestResult[] = [...forbidden, ...result.tests];
      if (!result.error) {
        const out = checkStdout(result.stdout, validation.expectedStdout, validation.strictOutput);
        if (out) results.push(out);
      }
      const passed = !result.error && results.length > 0 && results.every((r) => r.passed);
      const next = { passed, results, error: result.error, timedOut: result.timedOut };
      if (result.error?.type !== "Stopped") setReport(next);
      return next;
    },
    [execute, language],
  );

  const submitInput = useCallback((line: string | null) => {
    pendingRef.current?.resolve(line);
    pendingRef.current = null;
    setPendingInput(null);
  }, []);

  const stop = useCallback(() => runner.stop(), [runner]);

  return {
    status,
    statusDetail,
    lines,
    pendingInput,
    submitInput,
    errorLine,
    report,
    preview,
    run,
    grade,
    stop,
    clear,
    stdinText,
    setStdinText,
    interactiveInput: runner.interactiveInput,
    hasPreview: runner.hasPreview,
  };
}

export type Execution = ReturnType<typeof useExecution>;
