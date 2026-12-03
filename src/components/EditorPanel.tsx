import { useEffect, useRef, useState, type ReactNode } from "react";
import { FONT_SIZES, progress, useProgress } from "../state/progress";
import type { Execution } from "../hooks/useExecution";
import { CodeEditor } from "./CodeEditor";
import { ResetIcon, TextSizeIcon } from "./Icons";

interface Props {
  fileName: string;
  language: string;
  code: string;
  onChange: (code: string) => void;
  exec: Execution;
  onRun: () => void;
  onSubmit?: () => void;
  onReset: () => void;
  extraActions?: ReactNode;
}

function ResetButton({ onReset }: { onReset: () => void }) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      className={`btn btn-ghost ${armed ? "text-crimson-soft" : ""}`}
      title="Reset the editor to the starter code"
      onClick={() => {
        if (armed) {
          setArmed(false);
          onReset();
          return;
        }
        setArmed(true);
        timer.current = window.setTimeout(() => setArmed(false), 3000);
      }}
    >
      <ResetIcon size={14} />
      {armed ? "Confirm reset" : "Reset"}
    </button>
  );
}

export function EditorPanel({ fileName, language, code, onChange, exec, onRun, onSubmit, onReset, extraActions }: Props) {
  const fontSize = useProgress((p) => p.settings.fontSize);
  const running = exec.status === "running";
  const cycleFont = () => {
    const i = FONT_SIZES.indexOf(fontSize);
    progress.setFontSize(FONT_SIZES[(i + 1) % FONT_SIZES.length]);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line pr-2">
        <div className="flex h-full items-center px-4 font-mono text-[12px] text-mute">
          {fileName}
        </div>
        <div className="flex-1" />
        {extraActions}
        <button className="btn btn-ghost" onClick={cycleFont} title={`Font size: ${fontSize}px`}>
          <TextSizeIcon size={15} />
          <span className="font-mono text-[11px]">{fontSize}</span>
        </button>
        <ResetButton onReset={onReset} />
        {running ? (
          <button className="btn" onClick={exec.stop} title="Stop the running program">
            Stop
          </button>
        ) : (
          <button className="btn" onClick={onRun} title="Run (Ctrl+Enter)">
            Run <span className="kbd">Ctrl+Enter</span>
          </button>
        )}
        {onSubmit && (
          <button className="btn btn-primary" onClick={onSubmit} disabled={running} title="Ctrl+Shift+Enter">
            Check my code
          </button>
        )}
      </div>
      <div className="min-h-0 flex-1">
        <CodeEditor
          value={code}
          onChange={onChange}
          language={language}
          fontSize={fontSize}
          errorLine={exec.errorLine}
          onRun={onRun}
          onSubmit={onSubmit}
        />
      </div>
    </div>
  );
}
