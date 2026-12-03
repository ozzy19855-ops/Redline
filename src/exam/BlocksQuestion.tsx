import { useState } from "react";
import { BlocksEditor } from "../blocks/BlocksEditor";
import { parseProject, Runtime } from "../blocks/runtime";
import { Stage, StageFit } from "../blocks/Stage";
import { PlayIcon, StopIcon } from "../components/Icons";
import { SplitPane } from "../components/SplitPane";
import { useProgress } from "../state/progress";

export function BlocksQuestion({ value, onChange }: { value: string; onChange: (json: string) => void }) {
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  const [running, setRunning] = useState(false);
  const fontSize = useProgress((p) => p.settings.fontSize);

  const run = () => {
    runtime?.stopAll();
    const rt = new Runtime(parseProject(value));
    rt.greenFlag();
    setRuntime(rt);
    setRunning(true);
  };

  return (
    <SplitPane direction="column" initial={0.6} min={140} storageKey="exam-blocks" className="h-full">
      <div className="flex h-full flex-col bg-ink">
        <div className="flex h-10 shrink-0 items-center justify-end gap-1 border-b border-line pr-2">
          {running && runtime?.running ? (
            <button className="btn" onClick={() => (runtime.stopAll(), setRunning(false))}>
              <StopIcon size={12} className="text-crimson" /> Stop
            </button>
          ) : (
            <button className="btn" onClick={run}>
              <PlayIcon size={12} className="text-pass" /> Run
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1">
          <BlocksEditor value={value} onChange={onChange} scale={0.62 + (fontSize - 13) * 0.07} />
        </div>
      </div>
      <div className="h-full bg-ink">
        <StageFit>
          <Stage runtime={runtime} onFinished={() => setRunning(false)} />
        </StageFit>
      </div>
    </SplitPane>
  );
}
