import { useState } from "react";
import type { CourseManifest, Lesson } from "../courses";
import { highlight, renderMarkdown } from "../lib/markdown";
import { href } from "../lib/router";
import { lessonKey, progress, useProgress } from "../state/progress";
import { CheckIcon, ChevronDown, ChevronLeft, ChevronRight, LockIcon } from "./Icons";

export interface Celebration {
  xp: number;
  firstTime: boolean;
  badge: string | null;
  streakExtended: boolean;
  freezeEarned: boolean;
}

interface Props {
  manifest: CourseManifest;
  lesson: Lesson;
  moduleIndex: number;
  moduleTitle: string;
  prev: string | null;
  next: string | null;
  passedNow: boolean;
  celebration: Celebration | null;
  /** Visual courses load the reference solution into the editor instead of showing source. */
  onLoadSolution?: () => void;
}

function Markdown({ source }: { source: string }) {
  return <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(source) }} />;
}

export function LessonPane({ manifest, lesson, moduleIndex, moduleTitle, prev, next, passedNow, celebration, onLoadSolution }: Props) {
  const key = lessonKey(manifest.id, lesson.id);
  const completed = useProgress((p) => Boolean(p.completed[key]));
  const hintsShown = useProgress((p) => p.hints[key] ?? 0);
  const [showSolution, setShowSolution] = useState(false);
  const [hintsOpen, setHintsOpen] = useState(true);
  const allHints = hintsShown >= lesson.hints.length;
  const ticked = completed || passedNow;

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-6 pt-6 pb-24">
          <p className="text-[13px] text-mute">
            Module {moduleIndex + 1}: {moduleTitle}
          </p>
          <h1 className="mt-1 text-[26px] leading-tight font-semibold tracking-[-0.02em]">{lesson.title}</h1>
          <p className="num mt-2 text-[13px] text-mute">
            {lesson.xpReward} XP, about {lesson.estimatedMinutes} min{completed && <span className="text-crimson">. Done</span>}
          </p>

          {celebration && (
            <div className="rise mt-5 border-l-2 border-crimson pl-4">
              <div className="text-[15px] font-semibold">Done{celebration.firstTime ? `, +${celebration.xp} XP` : ""}</div>
              {celebration.streakExtended && <p className="mt-1 text-[14px] text-mute">That's today's goal hit.</p>}
              {celebration.freezeEarned && <p className="mt-1 text-[14px] text-mute">You got a streak freeze.</p>}
              {celebration.badge && <p className="mt-1 text-[14px] text-mute">You finished {celebration.badge}.</p>}
              {next && (
                <a href={href.lesson(manifest.id, next)} className="btn btn-primary mt-3">
                  Next lesson <ChevronRight size={14} />
                </a>
              )}
            </div>
          )}

          <div className="mt-5">
            <Markdown source={lesson.theoryMarkdown} />
          </div>

          <section className="mt-8 border-t-2 border-snow pt-4">
            <h2 className="mb-2 text-[17px] font-semibold">Your task</h2>
            <Markdown source={lesson.taskDescription} />
            {lesson.checklist && lesson.checklist.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-line pt-3">
                {lesson.checklist.map((item, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px]">
                    <span
                      className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-[2px] border ${
                        ticked ? "border-snow bg-snow text-ink" : "border-line-strong"
                      }`}
                    >
                      {ticked && <CheckIcon size={10} strokeWidth={3} />}
                    </span>
                    <span className={ticked ? "text-mute line-through decoration-crimson" : "text-snow"} dangerouslySetInnerHTML={{ __html: inlineCode(item) }} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {lesson.hints.length > 0 && (
            <section className="mt-6">
              <button
                className="flex w-full items-center justify-between py-2 text-[14px] font-medium"
                onClick={() => setHintsOpen((o) => !o)}
                aria-expanded={hintsOpen}
              >
                <span className="num">
                  Hints <span className="text-mute">({hintsShown} of {lesson.hints.length} shown)</span>
                </span>
                <ChevronDown size={14} className={`text-dim transition-transform ${hintsOpen ? "rotate-180" : ""}`} />
              </button>
              {hintsOpen && (
                <div className="pt-1 pb-2">
                  <ol className="space-y-2">
                    {lesson.hints.slice(0, hintsShown).map((hint, i) => (
                      <li key={i} className="rise flex gap-2 text-[13px]">
                        <span className="num text-mute">{i + 1}.</span>
                        <div className="prose text-[13px]" dangerouslySetInnerHTML={{ __html: renderMarkdown(hint) }} />
                      </li>
                    ))}
                  </ol>
                  {!allHints ? (
                    <button className="btn mt-2" onClick={() => progress.revealHint(key, lesson.hints.length)}>
                      {hintsShown === 0 ? "Show first hint" : "Show next hint"}
                    </button>
                  ) : (
                    <div className="mt-3 border-t border-line pt-3">
                      {onLoadSolution ? (
                        <button className="btn" onClick={onLoadSolution}>
                          Load reference solution into the editor
                        </button>
                      ) : (
                        <>
                          <button className="btn btn-ghost px-0" onClick={() => setShowSolution((s) => !s)}>
                            {showSolution ? "Hide reference solution" : "Show reference solution"}
                          </button>
                          {showSolution && (
                            <pre className="code-block">
                              <code dangerouslySetInnerHTML={{ __html: highlight(lesson.solutionCode, manifest.language) }} />
                            </pre>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <nav className="flex shrink-0 items-center justify-between border-t border-line px-4 py-2">
        {prev ? (
          <a href={href.lesson(manifest.id, prev)} className="btn btn-ghost">
            <ChevronLeft size={14} /> Previous
          </a>
        ) : (
          <span />
        )}
        {next &&
          (completed ? (
            <a href={href.lesson(manifest.id, next)} className="btn btn-primary">
              Next <ChevronRight size={14} />
            </a>
          ) : (
            <span title="Complete this lesson to unlock Next">
              <button className="btn btn-ghost" disabled aria-label="Next (locked): complete this lesson to unlock it">
                <LockIcon size={13} /> Next
              </button>
            </span>
          ))}
      </nav>
    </div>
  );
}

const inlineCode = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/`([^`]+)`/g, '<code class="rounded-[2px] bg-raised px-1 font-mono text-[0.86em] text-snow">$1</code>');
