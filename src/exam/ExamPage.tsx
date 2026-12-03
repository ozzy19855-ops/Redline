import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { lessonOrder, loadManifest, type CourseManifest } from "../courses";
import { useAsync } from "../hooks/useAsync";
import { useExecution } from "../hooks/useExecution";
import type { RunnerType } from "../runners";
import { renderMarkdown } from "../lib/markdown";
import { href, navigate } from "../lib/router";
import { gradeProject } from "../blocks/runtime";
import { emptyExam, lessonKey, MAX_EXAM_ATTEMPTS, progress, useProgress, type ActiveExam } from "../state/progress";
import { ConsolePanel } from "../components/ConsolePanel";
import { EditorPanel } from "../components/EditorPanel";
import { PreviewFrame } from "../components/OutputTabs";
import { AwardIcon, CheckIcon, ClockIcon, CrossIcon, LockIcon } from "../components/Icons";
import { SplitPane } from "../components/SplitPane";
import { TopBar } from "../components/TopBar";
import { formatClock, gradeCodeAnswer, loadExam, pickQuestions, type ExamBank, type ExamQuestion, type QuestionMark } from "./exam";

const BlocksQuestion = lazy(() => import("./BlocksQuestion").then((m) => ({ default: m.BlocksQuestion })));

interface Marked {
  score: number;
  passed: boolean;
  marks: QuestionMark[];
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-xl px-6 py-14 text-center">{children}</div>
    </main>
  );
}

function CodeQuestion({ question, value, onChange, manifest }: { question: ExamQuestion; value: string; onChange: (v: string) => void; manifest: CourseManifest }) {
  const language = manifest.language;
  const exec = useExecution(manifest.runnerType as RunnerType, language);
  const codeRef = useRef(value);
  codeRef.current = value;
  const run = useCallback(() => void exec.run(codeRef.current, question.validation), [exec, question.validation]);
  return (
    <SplitPane direction="column" initial={0.65} min={120} storageKey="exam-code" className="h-full">
      <EditorPanel
        fileName={manifest.fileName ?? "main.py"}
        language={language}
        code={value}
        onChange={onChange}
        exec={exec}
        onRun={run}
        onReset={() => onChange(question.starterCode)}
      />
      <div className="flex h-full flex-col bg-ink">
        <div className="flex h-9 shrink-0 items-center border-b border-line px-3 text-[12px] font-medium">
          {exec.hasPreview ? "Page preview" : "Output"}
        </div>
        <div className="min-h-0 flex-1">
          {exec.hasPreview ? (
            <PreviewFrame html={exec.preview} />
          ) : (
            <ConsolePanel exec={exec} showStdinBox={!exec.interactiveInput && /\binput\s*\(/.test(value)} />
          )}
        </div>
      </div>
    </SplitPane>
  );
}

function ActiveExamView({
  manifest,
  bank,
  active,
  onSubmit,
}: {
  manifest: CourseManifest;
  bank: ExamBank;
  active: ActiveExam;
  onSubmit: (drafts: Record<string, string>) => void;
}) {
  const questions = useMemo(
    () => active.questionIds.map((id) => bank.pool.find((q) => q.id === id)).filter((q): q is ExamQuestion => Boolean(q)),
    [active.questionIds, bank.pool],
  );
  const [current, setCurrent] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>(() => ({ ...active.drafts }));
  const [now, setNow] = useState(Date.now());
  const [confirming, setConfirming] = useState(false);
  const submitted = useRef(false);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;

  const remaining = active.deadline - now;
  const submit = useCallback(() => {
    if (submitted.current) return;
    submitted.current = true;
    onSubmit(draftsRef.current);
  }, [onSubmit]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (remaining <= 0) submit();
  }, [remaining, submit]);

  const q = questions[current];
  const value = drafts[q.id] ?? q.starterCode;
  const setValue = (code: string) => {
    setDrafts((d) => ({ ...d, [q.id]: code }));
    progress.saveExamDraft(manifest.id, q.id, code);
  };
  const touched = (question: ExamQuestion) => drafts[question.id] !== undefined && drafts[question.id] !== question.starterCode;
  const urgent = remaining < 60_000;

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-ink px-4">
        <div className="min-w-0">
          <div className="label">{bank.title}</div>
          <div className="text-[13px] text-mute">
            Attempt {active.attempt} of {MAX_EXAM_ATTEMPTS}, pass mark {bank.passPercent}%
          </div>
        </div>
        <div className="flex-1" />
        <div
          role="timer"
          aria-label="Time remaining"
          className={`flex items-center gap-2 rounded-[3px] border px-4 py-1.5 font-mono text-2xl font-semibold tabular-nums ${
            urgent ? "animate-pulse border-crimson text-crimson-soft" : "border-line text-snow"
          }`}
        >
          <ClockIcon size={18} />
          {formatClock(remaining)}
        </div>
        <button
          className={`btn ${confirming ? "btn-primary" : ""}`}
          onClick={() => (confirming ? submit() : (setConfirming(true), window.setTimeout(() => setConfirming(false), 4000)))}
        >
          {confirming ? "Click again to submit" : "Submit exam"}
        </button>
      </header>
      <SplitPane direction="row" initial={0.34} min={280} storageKey="exam-main" className="min-h-0 flex-1">
        <div className="flex h-full flex-col bg-panel/40">
          <nav className="flex shrink-0 gap-1.5 border-b border-line p-3">
            {questions.map((question, i) => (
              <button
                key={question.id}
                onClick={() => setCurrent(i)}
                className={`grid h-8 w-8 place-items-center rounded-[3px] border font-mono text-[12px] ${
                  i === current ? "border-crimson bg-crimson/10 text-snow" : touched(question) ? "border-line-strong text-snow" : "border-line text-dim"
                }`}
                title={question.title}
              >
                {i + 1}
              </button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <div className="flex items-center gap-2">
              <span className={`rounded border px-1.5 text-[10px] font-semibold uppercase tracking-wider ${q.type === "debug" ? "border-warn/50 text-warn" : "border-crimson/40 text-crimson-soft"}`}>
                {q.type === "debug" ? "Debugging" : "Practical"}
              </span>
              <span className="text-[12px] text-dim">
                Question {current + 1} of {questions.length}
              </span>
            </div>
            <h1 className="mt-2 text-xl font-semibold">{q.title}</h1>
            <div className="prose mt-3" dangerouslySetInnerHTML={{ __html: renderMarkdown(q.prompt) }} />
            <p className="mt-6 text-[12px] text-dim">
              Answers are checked with hidden tests when you submit. You can run your code as often as you like. The exam submits itself at 00:00.
            </p>
            <div className="mt-4 flex gap-2">
              <button className="btn" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}>
                Previous
              </button>
              <button className="btn" disabled={current === questions.length - 1} onClick={() => setCurrent((c) => c + 1)}>
                Next question
              </button>
            </div>
          </div>
        </div>
        <div className="h-full">
          {manifest.runnerType === "blocks" ? (
            <Suspense fallback={<div className="grid h-full place-items-center text-[13px] text-dim">Loading blocks…</div>}>
              <BlocksQuestion key={q.id} value={value} onChange={setValue} />
            </Suspense>
          ) : (
            <CodeQuestion key={q.id} question={q} value={value} onChange={setValue} manifest={manifest} />
          )}
        </div>
      </SplitPane>
    </div>
  );
}

export function ExamPage({ courseId }: { courseId: string }) {
  const manifest = useAsync(() => loadManifest(courseId), [courseId]);
  const bank = useAsync(() => loadExam(courseId), [courseId]);
  const record = useProgress((p) => p.exams[courseId]) ?? emptyExam();
  const completed = useProgress((p) => p.completed);
  const certificate = useProgress((p) => p.certificates[courseId]);
  const [marking, setMarking] = useState(false);
  const [marked, setMarked] = useState<Marked | null>(null);

  const finish = useCallback(
    async (drafts: Record<string, string>) => {
      if (!manifest.data || !bank.data) return;
      const active = progress.get().exams[courseId]?.active;
      if (!active) return;
      setMarking(true);
      const marks: QuestionMark[] = [];
      for (const id of active.questionIds) {
        const question = bank.data.pool.find((q) => q.id === id);
        if (!question) continue;
        const code = drafts[id] ?? question.starterCode;
        if (manifest.data.runnerType === "blocks") {
          const { results } = gradeProject(code, question.validation.testCode ?? "", { answers: question.validation.stdin });
          marks.push({ id, passed: results.length > 0 && results.every((r) => r.passed), results });
        } else {
          marks.push(await gradeCodeAnswer(code, question, manifest.data.language, manifest.data.runnerType as RunnerType));
        }
      }
      const score = Math.round((marks.filter((m) => m.passed).length / Math.max(1, marks.length)) * 100);
      const passed = score >= bank.data.passPercent;
      progress.finishExam(courseId, score, passed, manifest.data.title);
      setMarked({ score, passed, marks });
      setMarking(false);
    },
    [bank.data, courseId, manifest.data],
  );

  // A deadline that passed while the app was closed submits whatever was saved.
  useEffect(() => {
    if (record.active && Date.now() >= record.active.deadline && manifest.data && bank.data && !marking && !marked) {
      void finish(record.active.drafts);
    }
  }, [record.active, manifest.data, bank.data, finish, marking, marked]);

  if (manifest.loading || bank.loading) return <div className="grid h-full place-items-center text-[13px] text-dim">Loading exam…</div>;
  if (!manifest.data || !bank.data) {
    return (
      <div className="flex h-full flex-col">
        <TopBar active="hub" />
        <Centered>
          <p className="text-[14px] text-mute">This course doesn't have a final exam yet.</p>
        </Centered>
      </div>
    );
  }

  const m = manifest.data;
  const b = bank.data;
  const order = lessonOrder(m);
  const done = order.filter((l) => completed[lessonKey(m.id, l.lessonId)]).length;
  const unlocked = done === order.length;

  if (marking) {
    return (
      <div className="flex h-full flex-col">
        <TopBar active="hub" />
        <Centered>
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-line border-t-crimson" />
          <p className="mt-4 text-[14px] text-mute">Marking your answers…</p>
        </Centered>
      </div>
    );
  }

  if (record.active && !marked) {
    return <ActiveExamView manifest={m} bank={b} active={record.active} onSubmit={(drafts) => void finish(drafts)} />;
  }

  const attemptsLeft = MAX_EXAM_ATTEMPTS - record.attemptsUsed;

  return (
    <div className="flex h-full flex-col">
      <TopBar active="hub">
        <div className="border-l border-line pl-4 text-[13px] text-dim">{b.title}</div>
      </TopBar>
      <Centered>
        {marked ? (
          <div className="rise">
            <div className={`mx-auto grid h-16 w-16 place-items-center rounded-full border ${marked.passed ? "border-pass bg-pass/10 text-pass" : "border-crimson bg-crimson/10 text-crimson"}`}>
              {marked.passed ? <AwardIcon size={28} /> : <CrossIcon size={28} />}
            </div>
            <h1 className="mt-5 text-2xl font-semibold">{marked.passed ? "You passed!" : "Not this time"}</h1>
            <p className="mt-1 font-mono text-4xl font-semibold">{marked.score}%</p>
            <p className="mt-1 text-[13px] text-dim">Pass mark {b.passPercent}%</p>
            <ul className="mx-auto mt-6 max-w-sm divide-y divide-line rounded-[3px] border border-line bg-panel text-left">
              {marked.marks.map((mark, i) => {
                const question = b.pool.find((q) => q.id === mark.id);
                return (
                  <li key={mark.id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                    <span className={mark.passed ? "text-pass" : "text-crimson-soft"}>{mark.passed ? <CheckIcon size={15} /> : <CrossIcon size={15} />}</span>
                    <span className="text-dim">{i + 1}.</span>
                    <span className="truncate">{question?.title}</span>
                  </li>
                );
              })}
            </ul>
            <div className="mt-6 flex justify-center gap-2">
              {marked.passed ? (
                <a href={href.certificate(courseId)} className="btn btn-primary">
                  View certificate
                </a>
              ) : record.needsReview ? (
                <a href={href.review()} className="btn btn-primary">
                  Complete a review to unlock retakes
                </a>
              ) : (
                <button className="btn btn-primary" onClick={() => setMarked(null)}>
                  Try again ({attemptsLeft} left)
                </button>
              )}
              <a href={href.hub()} className="btn">
                Back to courses
              </a>
            </div>
          </div>
        ) : !unlocked ? (
          <>
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-line text-dim">
              <LockIcon size={22} />
            </div>
            <h1 className="mt-5 text-2xl font-semibold">{b.title}</h1>
            <p className="mt-2 text-[14px] text-mute">
              Finish every lesson to unlock the final exam. You've completed {done} of {order.length}.
            </p>
            <a href={href.lesson(courseId)} className="btn btn-primary mt-6">
              Continue the course
            </a>
          </>
        ) : record.needsReview ? (
          <>
            <h1 className="text-2xl font-semibold">Both attempts used</h1>
            <p className="mt-2 text-[14px] text-mute">Do a Review session first. That gives you two more attempts with new questions.</p>
            <a href={href.review()} className="btn btn-primary mt-6">
              Start a review
            </a>
          </>
        ) : (
          <>
            {certificate && (
              <a href={href.certificate(courseId)} className="mb-6 inline-flex items-center gap-2 rounded-[3px] border border-pass/50 bg-pass/10 px-3 py-1.5 text-[13px] text-pass">
                <AwardIcon size={15} /> You passed with {certificate.score}%. See your certificate
              </a>
            )}
            <h1 className="text-2xl font-semibold">{b.title}</h1>
            <p className="mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-mute">
              {b.questionsPerAttempt} questions, {Math.round(b.timeLimitSeconds / 60)} minutes. Get {b.passPercent}% to pass. The clock keeps going if you close the app, and
              the exam hands itself in when time's up. You have {attemptsLeft} of {MAX_EXAM_ATTEMPTS} attempts left.
            </p>
            <button
              className="btn btn-primary mt-8 h-10 px-6 text-[14px]"
              onClick={() => {
                const started = progress.startExam(courseId, pickQuestions(b, record.history), b.timeLimitSeconds);
                if (!started) navigate(href.exam(courseId));
              }}
            >
              Start attempt {record.attemptsUsed + 1} of {MAX_EXAM_ATTEMPTS}
            </button>
          </>
        )}
      </Centered>
    </div>
  );
}
