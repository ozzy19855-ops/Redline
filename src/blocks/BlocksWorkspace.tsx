import { useCallback, useState, type ReactNode } from "react";
import { moduleOf, neighbours, type CourseManifest, type Lesson } from "../courses";
import { CourseMap } from "../components/CourseMap";
import { CheckIcon, CrossIcon, ResetIcon, TextSizeIcon } from "../components/Icons";
import { LessonPane, type Celebration } from "../components/LessonPane";
import { SplitPane } from "../components/SplitPane";
import { FONT_SIZES, lessonKey, progress, useProgress } from "../state/progress";
import { BlocksEditor } from "./BlocksEditor";
import { gradeProject, parseProject, Runtime, type BlocksTestResult } from "./runtime";
import { Stage, StageFit } from "./Stage";

type Tab = "stage" | "checks" | "map";

const zoomFor = (fontSize: number) => 0.62 + (fontSize - 13) * 0.07;

function Checks({ results }: { results: BlocksTestResult[] | null }) {
  if (!results) return <p className="p-4 text-[13px] text-dim">Press Check my code to test your project.</p>;
  const passed = results.length > 0 && results.every((r) => r.passed);
  return (
    <div className="h-full overflow-y-auto p-3">
      <div className="rise rounded-[3px] border border-line bg-panel">
        <div className={`flex items-center gap-2 border-b border-line px-3 py-2 text-[13px] font-semibold ${passed ? "text-pass" : "text-crimson-soft"}`}>
          {passed ? <CheckIcon /> : <CrossIcon />}
          {passed ? "All checks passed" : `${results.filter((r) => r.passed).length} of ${results.length} checks passed`}
        </div>
        <ul className="divide-y divide-line">
          {results.map((r, i) => (
            <li key={i} className="flex gap-2 px-3 py-2 text-[13px]">
              <span className={`mt-0.5 ${r.passed ? "text-pass" : "text-crimson-soft"}`}>
                {r.passed ? <CheckIcon size={14} /> : <CrossIcon size={14} />}
              </span>
              <div className="min-w-0">
                <div className={r.passed ? "text-mute" : "text-snow"}>{r.name}</div>
                {!r.passed && r.message && <div className="mt-1 text-dim">{r.message}</div>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function BlocksWorkspace({ manifest, lesson }: { manifest: CourseManifest; lesson: Lesson }) {
  const key = lessonKey(manifest.id, lesson.id);
  const [code, setCode] = useState(() => progress.get().drafts[key]?.code ?? lesson.starterCode);
  const [runtime, setRuntime] = useState<Runtime | null>(null);
  const [running, setRunning] = useState(false);
  const [tab, setTab] = useState<Tab>("stage");
  const [results, setResults] = useState<BlocksTestResult[] | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const fontSize = useProgress((p) => p.settings.fontSize);

  const mod = moduleOf(manifest, lesson.id);
  const moduleIndex = mod ? manifest.modules.indexOf(mod) : 0;
  const { prev, next } = neighbours(manifest, lesson.id);

  const onChange = useCallback(
    (json: string) => {
      setCode(json);
      progress.saveDraft(key, json);
    },
    [key],
  );

  const run = () => {
    runtime?.stopAll();
    const rt = new Runtime(parseProject(code));
    rt.greenFlag();
    setRuntime(rt);
    setRunning(true);
    setTab("stage");
  };

  const stop = () => {
    runtime?.stopAll();
    setRunning(false);
  };

  const submit = () => {
    runtime?.stopAll();
    setRunning(false);
    setCelebration(null);
    const { results: checks } = gradeProject(code, lesson.validation.testCode ?? "", { answers: lesson.validation.stdin });
    setResults(checks);
    setTab("checks");
    if (checks.length && checks.every((r) => r.passed)) {
      const result = progress.completeLesson(manifest.id, lesson.id, lesson.xpReward, mod ?? undefined);
      setCelebration({ xp: lesson.xpReward, ...result });
    }
  };

  const [armed, setArmed] = useState(false);
  const reset = () => {
    if (!armed) {
      setArmed(true);
      window.setTimeout(() => setArmed(false), 3000);
      return;
    }
    setArmed(false);
    setCode(lesson.starterCode);
    progress.clearDraft(key);
    setResults(null);
    setCelebration(null);
    runtime?.stopAll();
    setRuntime(null);
  };

  const cycleZoom = () => {
    const i = FONT_SIZES.indexOf(fontSize);
    progress.setFontSize(FONT_SIZES[(i + 1) % FONT_SIZES.length]);
  };

  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: "stage", label: "Stage", icon: null },
    { id: "checks", label: "Checks", icon: null },
    { id: "map", label: "All lessons", icon: null },
  ];

  return (
    <SplitPane direction="row" initial={0.34} min={300} storageKey="blocks-main" className="h-full">
      <LessonPane
        manifest={manifest}
        lesson={lesson}
        moduleIndex={moduleIndex}
        moduleTitle={mod?.title ?? ""}
        prev={prev}
        next={next}
        passedNow={results?.every((r) => r.passed) ?? false}
        celebration={celebration}
        onLoadSolution={() => onChange(lesson.solutionCode)}
      />
      <SplitPane direction="column" initial={0.58} min={140} storageKey="blocks-right" className="h-full">
        <div className="flex h-full min-h-0 flex-col bg-ink">
          <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line pr-2">
            <div className="flex h-full items-center px-4 font-mono text-[12px] text-mute">
              {manifest.fileName ?? "project"}
            </div>
            <div className="flex-1" />
            <button className="btn btn-ghost" onClick={cycleZoom} title="Block size">
              <TextSizeIcon size={15} />
            </button>
            <button className={`btn btn-ghost ${armed ? "text-crimson-soft" : ""}`} onClick={reset}>
              <ResetIcon size={14} />
              {armed ? "Confirm reset" : "Reset"}
            </button>
            {running && runtime?.running ? (
              <button className="btn" onClick={stop}>
                Stop
              </button>
            ) : (
              <button className="btn" onClick={run} title="Click the flag to run your project">
                Run
              </button>
            )}
            <button className="btn btn-primary" onClick={submit}>
              Check my code
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <BlocksEditor value={code} onChange={onChange} scale={zoomFor(fontSize)} />
          </div>
        </div>
        <div className="flex h-full min-h-0 flex-col bg-ink">
          <div role="tablist" className="flex h-9 shrink-0 border-b border-line">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 px-4 text-[13px] ${
                  tab === t.id ? "text-snow shadow-[inset_0_-2px_0_var(--color-crimson)]" : "text-mute hover:text-snow"
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">
            {tab === "stage" && (
              <StageFit>
                <Stage runtime={runtime} onFinished={() => setRunning(false)} />
              </StageFit>
            )}
            {tab === "checks" && <Checks results={results} />}
            {tab === "map" && <CourseMap manifest={manifest} currentLessonId={lesson.id} />}
          </div>
        </div>
      </SplitPane>
    </SplitPane>
  );
}
