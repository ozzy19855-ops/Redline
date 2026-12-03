import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { frontier, isUnlocked, loadLesson, loadManifest, moduleOf, neighbours, type CourseManifest, type Lesson } from "../courses";
import { useAsync } from "../hooks/useAsync";
import { useExecution } from "../hooks/useExecution";
import type { RunnerType } from "../runners";
import { href, navigate } from "../lib/router";
import { lessonKey, progress, useProgress } from "../state/progress";
import { ConsolePanel } from "./ConsolePanel";
import { CourseMap } from "./CourseMap";
import { EditorPanel } from "./EditorPanel";
import { LessonPane, type Celebration } from "./LessonPane";
import { OutputTabs, PreviewFrame, type OutputTab } from "./OutputTabs";
import { SplitPane } from "./SplitPane";
import { LockIcon } from "./Icons";
import { TopBar } from "./TopBar";

const BlocksWorkspace = lazy(() => import("../blocks/BlocksWorkspace").then((m) => ({ default: m.BlocksWorkspace })));

function LessonWorkspace({ manifest, lesson }: { manifest: CourseManifest; lesson: Lesson }) {
  if (manifest.runnerType === "blocks") {
    return (
      <Suspense fallback={<div className="grid h-full place-items-center text-[13px] text-dim">Loading blocks…</div>}>
        <BlocksWorkspace manifest={manifest} lesson={lesson} />
      </Suspense>
    );
  }
  return <CodeLessonWorkspace manifest={manifest} lesson={lesson} runnerType={manifest.runnerType} />;
}

function CodeLessonWorkspace({ manifest, lesson, runnerType }: { manifest: CourseManifest; lesson: Lesson; runnerType: RunnerType }) {
  const key = lessonKey(manifest.id, lesson.id);
  const exec = useExecution(runnerType, manifest.language);
  const [code, setCode] = useState(() => progress.get().drafts[key]?.code ?? lesson.starterCode);
  const [tab, setTab] = useState<OutputTab>("console");
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const codeRef = useRef(code);
  codeRef.current = code;

  const mod = moduleOf(manifest, lesson.id);
  const moduleIndex = mod ? manifest.modules.indexOf(mod) : 0;
  const { prev, next } = neighbours(manifest, lesson.id);
  const usesInput = /\binput\s*\(/.test(code);

  const onChange = useCallback(
    (value: string) => {
      setCode(value);
      progress.saveDraft(key, value);
    },
    [key],
  );

  const run = useCallback(() => {
    setTab(exec.hasPreview ? "preview" : "console");
    void exec.run(codeRef.current, lesson.validation);
  }, [exec, lesson.validation]);

  const submit = useCallback(async () => {
    setTab("console");
    setCelebration(null);
    const report = await exec.grade(codeRef.current, lesson.validation);
    if (report.passed) {
      const result = progress.completeLesson(manifest.id, lesson.id, lesson.xpReward, mod ?? undefined);
      setCelebration({ xp: lesson.xpReward, ...result });
    }
  }, [exec, lesson, manifest.id, mod]);

  const reset = useCallback(() => {
    setCode(lesson.starterCode);
    progress.clearDraft(key);
    exec.clear();
    setCelebration(null);
  }, [exec, key, lesson.starterCode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.defaultPrevented) return;
      if ((e.target as HTMLElement | null)?.closest(".cm-editor, input, textarea")) return;
      e.preventDefault();
      if (e.shiftKey) void submit();
      else run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run, submit]);

  const tabs: OutputTab[] = exec.hasPreview ? ["console", "preview", "map"] : ["console", "map"];

  return (
    <SplitPane direction="row" initial={0.38} min={300} storageKey="lesson-main" className="h-full">
      <LessonPane
        manifest={manifest}
        lesson={lesson}
        moduleIndex={moduleIndex}
        moduleTitle={mod?.title ?? ""}
        prev={prev}
        next={next}
        passedNow={exec.report?.passed ?? false}
        celebration={celebration}
      />
      <SplitPane direction="column" initial={0.6} min={120} storageKey="lesson-right" className="h-full">
        <EditorPanel
          fileName={manifest.fileName ?? "main.py"}
          language={manifest.language}
          code={code}
          onChange={onChange}
          exec={exec}
          onRun={run}
          onSubmit={submit}
          onReset={reset}
        />
        <OutputTabs tabs={tabs} active={tab} onChange={setTab}>
          {tab === "console" && <ConsolePanel exec={exec} showStdinBox={usesInput && !exec.interactiveInput} />}
          {tab === "preview" && <PreviewFrame html={exec.preview} />}
          {tab === "map" && <CourseMap manifest={manifest} currentLessonId={lesson.id} />}
        </OutputTabs>
      </SplitPane>
    </SplitPane>
  );
}

export function Workspace({ courseId, lessonId }: { courseId: string; lessonId: string | null }) {
  const manifest = useAsync(() => loadManifest(courseId), [courseId]);
  const lesson = useAsync(
    () => (lessonId ? loadLesson(courseId, lessonId) : Promise.resolve(null)),
    [courseId, lessonId],
  );

  const completed = useProgress((p) => p.completed);

  useEffect(() => {
    if (!manifest.data || lessonId) return;
    const target = frontier(manifest.data, progress.get().completed);
    if (target) navigate(href.lesson(courseId, target));
  }, [manifest.data, lessonId, courseId]);

  const locked = Boolean(manifest.data && lessonId && manifest.data.id === courseId && !isUnlocked(manifest.data, lessonId, completed));

  const mod = manifest.data && lessonId ? moduleOf(manifest.data, lessonId) : null;
  const error = manifest.error ?? lesson.error;

  return (
    <div className="flex h-full flex-col">
      <TopBar active="lesson">
        {manifest.data && lesson.data && (
          <div className="flex min-w-0 items-center gap-2 border-l border-line pl-4 text-[13px] text-dim">
            <span className="truncate">{manifest.data.title}</span>
            <span>/</span>
            <span className="truncate">{mod?.title}</span>
            <span>/</span>
            <span className="truncate text-snow">{lesson.data.title}</span>
          </div>
        )}
      </TopBar>
      <div className="min-h-0 flex-1">
        {error ? (
          <div className="grid h-full place-items-center text-center">
            <div>
              <p className="text-[14px] text-crimson-soft">{error}</p>
              <a href={href.hub()} className="btn mt-4">
                Back to courses
              </a>
            </div>
          </div>
        ) : locked && manifest.data ? (
          <div className="grid h-full place-items-center text-center">
            <div className="max-w-sm">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-line text-dim">
                <LockIcon size={20} />
              </div>
              <h1 className="mt-4 text-lg font-semibold">This lesson is locked</h1>
              <p className="mt-1 text-[13px] text-mute">Lessons unlock one at a time. Finish the one before it first.</p>
              <a href={href.lesson(courseId, frontier(manifest.data, completed) ?? undefined)} className="btn btn-primary mt-5">
                Go to your current lesson
              </a>
            </div>
          </div>
        ) : manifest.data?.id === courseId && lesson.data?.id === lessonId && !lesson.loading ? (
          <LessonWorkspace key={`${manifest.data.id}/${lesson.data.id}`} manifest={manifest.data} lesson={lesson.data} />
        ) : (
          <div className="grid h-full place-items-center text-[13px] text-dim">Loading lesson…</div>
        )}
      </div>
    </div>
  );
}
