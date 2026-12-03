import { useEffect, useRef, useState } from "react";
import type { Execution } from "../hooks/useExecution";
import { CheckIcon, CrossIcon } from "./Icons";

const lineStyles = {
  out: "text-snow/90",
  echo: "text-crimson-soft",
  err: "text-crimson-soft",
  info: "text-dim",
  error: "text-crimson-soft",
  trace: "text-crimson-soft",
} as const;

function StatusDot({ status, detail }: { status: Execution["status"]; detail: string | null }) {
  const map = {
    idle: ["bg-dim", "Idle"],
    loading: ["bg-dim animate-pulse", "Starting up"],
    ready: ["bg-pass", "Ready"],
    running: ["bg-crimson animate-pulse", "Running"],
    error: ["bg-crimson", "Couldn't start"],
  } as const;
  const [cls, label] = map[status];
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-dim" role="status">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cls}`} />
      <span className="truncate">{detail ?? label}</span>
    </span>
  );
}

function InputLine({ prompt, onSubmit }: { prompt: string; onSubmit: (v: string | null) => void }) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <form
      className="mt-1 flex items-center gap-2 rounded border border-crimson/50 bg-crimson/5 px-2 py-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(value);
      }}
    >
      <span className="console-text text-crimson-soft">›</span>
      <input
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "d" && e.ctrlKey) {
            e.preventDefault();
            onSubmit(null);
          }
        }}
        aria-label={prompt || "Program input"}
        placeholder="Type a response and press Enter"
        className="console-text flex-1 bg-transparent text-snow outline-none placeholder:text-dim"
      />
    </form>
  );
}

export function ConsolePanel({ exec, showStdinBox }: { exec: Execution; showStdinBox: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  const { lines, pendingInput, report, status, statusDetail } = exec;

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines, pendingInput, report]);

  const empty = lines.length === 0 && !report && !pendingInput;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-line px-3">
        <StatusDot status={status} detail={statusDetail} />
        <button className="btn btn-ghost h-6 px-2 text-[11px]" onClick={exec.clear} disabled={empty}>
          Clear
        </button>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {empty && (
          <p className="console-text text-dim">
            {status === "loading" ? (statusDetail ?? "Starting up…") : status === "error" && statusDetail ? statusDetail : "Output appears here. Press Run or Ctrl+Enter."}
          </p>
        )}
        {lines.map((line) => (
          <div key={line.id} className={`console-text ${lineStyles[line.kind]}`}>
            {line.text}
          </div>
        ))}
        {pendingInput && <InputLine prompt={pendingInput.prompt} onSubmit={exec.submitInput} />}

        {report && (
          <div className={`rise mt-4 border-l-2 pl-3 ${report.passed ? "border-snow" : "border-crimson"}`}>
            <div
              className={`flex items-center gap-2 py-1 text-[14px] font-semibold ${
                report.passed ? "text-pass" : "text-crimson-soft"
              }`}
            >
              {report.passed ? <CheckIcon /> : <CrossIcon />}
              {report.passed
                ? "All checks passed. Nice."
                : report.timedOut
                  ? "Timed out"
                  : report.error
                    ? report.error.type === "TypeCheck"
                      ? "Fix the type errors above first"
                      : `Your code raised ${report.error.type}`
                    : `${report.results.filter((r) => r.passed).length} of ${report.results.length} checks passed`}
            </div>
            {report.results.length > 0 && (
              <ul>
                {report.results.map((r, i) => (
                  <li key={i} className="flex gap-2 py-1.5 text-[13px]">
                    <span className={`mt-0.5 ${r.passed ? "text-pass" : "text-crimson-soft"}`}>
                      {r.passed ? <CheckIcon size={14} /> : <CrossIcon size={14} />}
                    </span>
                    <div className="min-w-0">
                      <div className={r.passed ? "text-mute" : "text-snow"}>{r.name}</div>
                      {!r.passed && r.message && <div className="console-text mt-1 text-dim">{r.message}</div>}
                      {r.passed && r.note && <div className="console-text mt-1 text-dim">{r.note}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {showStdinBox && (
        <div className="shrink-0 border-t border-line px-3 py-2">
          <label className="label mb-1 block" htmlFor="stdin-box">
            Program input, one line per input() call
          </label>
          <textarea
            id="stdin-box"
            value={exec.stdinText}
            onChange={(e) => exec.setStdinText(e.target.value)}
            rows={2}
            spellCheck={false}
            className="console-text w-full resize-y rounded border border-line bg-ink px-2 py-1 text-snow outline-none focus:border-line-strong"
          />
        </div>
      )}
    </div>
  );
}
