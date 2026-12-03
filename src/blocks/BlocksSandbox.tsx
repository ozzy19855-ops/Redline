import { useCallback, useState } from "react";
import { PlayIcon, ResetIcon, StopIcon, TextSizeIcon } from "../components/Icons";
import { BLOCKS_SANDBOX_STARTER, FONT_SIZES, progress, useProgress } from "../state/progress";
import { SplitPane } from "../components/SplitPane";
import { BlocksEditor } from "./BlocksEditor";
import { parseProject, Runtime } from "./runtime";
import { Stage, StageFit } from "./Stage";

const zoomFor = (fontSize: number) => 0.62 + (fontSize - 13) * 0.07;

export function BlocksSandbox() {
  const [code, setCode] = useState(() => progress.get().sandboxBlocks.code);
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  const [running, setRunning] = useState(false);
  const [armed, setArmed] = useState(false);
  const fontSize = useProgress((p) => p.settings.fontSize);

  const onChange = useCallback((json: string) => {
    setCode(json);
    progress.saveBlocksSandbox(json);
  }, []);

  const run = () => {
    runtime?.stopAll();
    const rt = new Runtime(parseProject(code));
    rt.greenFlag();
    setRuntime(rt);
    setRunning(true);
  };

  const reset = () => {
    if (!armed) {
      setArmed(true);
      window.setTimeout(() => setArmed(false), 3000);
      return;
    }
    setArmed(false);
    runtime?.stopAll();
    setRuntime(null);
    onChange(BLOCKS_SANDBOX_STARTER);
  };

  return (
    <SplitPane direction="row" initial={0.58} min={320} storageKey="blocks-sandbox" className="min-h-0 flex-1">
      <div className="flex h-full min-h-0 flex-col bg-ink">
        <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line pr-2">
          <div className="flex h-full items-center px-4 font-mono text-[12px] text-mute">scratchpad</div>
          <div className="flex-1" />
          <button className="btn btn-ghost" title="Block size" onClick={() => progress.setFontSize(FONT_SIZES[(FONT_SIZES.indexOf(fontSize) + 1) % FONT_SIZES.length])}>
            <TextSizeIcon size={15} />
          </button>
          <button className={`btn btn-ghost ${armed ? "text-crimson-soft" : ""}`} onClick={reset}>
            <ResetIcon size={14} />
            {armed ? "Confirm reset" : "Reset"}
          </button>
          {running && runtime?.running ? (
            <button className="btn" onClick={() => (runtime.stopAll(), setRunning(false))}>
              <StopIcon size={12} className="text-crimson" /> Stop
            </button>
          ) : (
            <button className="btn btn-primary" onClick={run}>
              <PlayIcon size={12} /> Run
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1">
          <BlocksEditor value={code} onChange={onChange} scale={zoomFor(fontSize)} />
        </div>
      </div>
      <div className="flex h-full flex-col bg-ink">
        <div className="flex h-10 shrink-0 items-center border-b border-line px-3 text-[12px] font-medium">Stage</div>
        <div className="min-h-0 flex-1">
          <StageFit>
            <Stage runtime={runtime} onFinished={() => setRunning(false)} />
          </StageFit>
        </div>
      </div>
    </SplitPane>
  );
}
