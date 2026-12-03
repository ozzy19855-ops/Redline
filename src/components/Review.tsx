import { useCallback, useEffect, useMemo, useState } from "react";
import { useAsync } from "../hooks/useAsync";
import { highlight } from "../lib/markdown";
import { href } from "../lib/router";
import { liveStreak, progress, useProgress } from "../state/progress";
import {
  buildSession,
  cardKey,
  loadReviewPool,
  XP_PER_CORRECT,
  XP_SESSION_BONUS,
  type SessionCard,
} from "../review/session";
import { CheckIcon, CrossIcon } from "./Icons";
import { TopBar } from "./TopBar";

const reshuffled = (card: SessionCard): SessionCard => ({
  ...card,
  retry: true,
  order: [...card.order].sort(() => Math.random() - 0.5),
});

interface Summary {
  firstTry: number;
  total: number;
  xp: number;
  streakExtended: boolean;
  freezeEarned: boolean;
  examsUnlocked?: boolean;
}

function Finished({ summary }: { summary: Summary }) {
  const streak = useProgress(liveStreak);
  return (
    <div className="rise mx-auto max-w-md text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-crimson bg-crimson/10 text-crimson">
        <CheckIcon size={28} />
      </div>
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">Review complete</h1>
      <p className="mt-1 text-[14px] text-mute">
        {summary.firstTry} of {summary.total} right first time
      </p>
      <p className="num mt-4 text-[15px]">
        +{summary.xp} XP, <span className="text-mute">{streak} day streak</span>
      </p>
      {summary.streakExtended && <p className="mt-4 text-[13px] text-snow">That's today's goal hit.</p>}
      {summary.freezeEarned && (
        <p className="mt-2 text-[13px] text-snow">You got a streak freeze.</p>
      )}
      {summary.examsUnlocked && (
        <p className="mt-2 text-[13px] text-snow">You can take the final exam again. You have 2 more attempts.</p>
      )}
      <div className="mt-6 flex justify-center gap-2">
        <a href={href.hub()} className="btn">
          Back to courses
        </a>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          Review again
        </button>
      </div>
    </div>
  );
}

export function Review() {
  const completed = useProgress((p) => p.completed);
  const pool = useAsync(() => loadReviewPool(progress.get().completed), []);
  const initial = useMemo(() => (pool.data ? buildSession(pool.data, progress.get().reviews) : null), [pool.data]);

  const [queue, setQueue] = useState<SessionCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [stats, setStats] = useState<Summary>({ firstTry: 0, total: 0, xp: 0, streakExtended: false, freezeEarned: false });
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (initial) {
      setQueue(initial);
      setStats((s) => ({ ...s, total: initial.length }));
    }
  }, [initial]);

  const card = queue?.[index];
  const correct = card && picked !== null ? card.order[picked] === card.question.answer : false;

  const choose = useCallback(
    (slot: number) => {
      if (!card || picked !== null) return;
      setPicked(slot);
      const right = card.order[slot] === card.question.answer;
      if (card.retry) {
        if (!right) setQueue((q) => (q ? [...q, reshuffled(card)] : q));
        return;
      }
      const xp = right ? XP_PER_CORRECT : 0;
      const result = progress.answerReview(cardKey(card), right, xp);
      setStats((s) => ({
        ...s,
        firstTry: s.firstTry + (right ? 1 : 0),
        xp: s.xp + xp,
        streakExtended: s.streakExtended || result.streakExtended,
        freezeEarned: s.freezeEarned || result.freezeEarned,
      }));
      if (!right) setQueue((q) => (q ? [...q, reshuffled(card)] : q));
    },
    [card, picked],
  );

  const advance = useCallback(() => {
    if (!queue || picked === null) return;
    if (index + 1 < queue.length) {
      setIndex(index + 1);
      setPicked(null);
      return;
    }
    const result = progress.awardBonus(XP_SESSION_BONUS);
    const unlocked = progress.unlockExamRetakes();
    setStats((s) => ({
      ...s,
      xp: s.xp + XP_SESSION_BONUS,
      streakExtended: s.streakExtended || result.streakExtended,
      freezeEarned: s.freezeEarned || result.freezeEarned,
      examsUnlocked: unlocked.length > 0,
    }));
    setDone(true);
  }, [index, picked, queue]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Enter") advance();
      const n = Number(e.key);
      if (card && n >= 1 && n <= card.order.length) choose(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, choose, card]);

  const noLessons = Object.keys(completed).length === 0;

  return (
    <div className="flex h-full flex-col">
      <TopBar active="review" />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-6 py-10">
          {pool.loading && <p className="text-center text-[13px] text-dim">Gathering questions…</p>}
          {pool.error && <p className="text-center text-[13px] text-crimson-soft">{pool.error}</p>}

          {!pool.loading && queue && queue.length === 0 && (
            <div className="text-center">
              <h1 className="text-xl font-semibold">Nothing to review yet</h1>
              <p className="mt-2 text-[14px] text-mute">
                {noLessons ? "Finish a lesson and its review questions unlock here." : "No questions available."}
              </p>
              <a href={href.hub()} className="btn btn-primary mt-5">
                Go to courses
              </a>
            </div>
          )}

          {done && <Finished summary={stats} />}

          {!done && queue && card && (
            <div key={`${index}-${card.question.id}`} className="rise">
              <div className="flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                  <div className="h-full bg-crimson transition-all" style={{ width: `${(index / queue.length) * 100}%` }} />
                </div>
                <span className="font-mono text-[12px] text-dim">
                  {index + 1}/{queue.length}
                </span>
              </div>

              <div className="mt-8 label">
                {card.retry ? "Try again: " : ""}
                {card.lessonTitle}
              </div>
              <h1 className="mt-1.5 text-xl font-semibold tracking-tight">{card.question.prompt}</h1>

              {card.question.code && (
                <pre className="code-block mt-4 text-[14px]">
                  <code dangerouslySetInnerHTML={{ __html: highlight(card.question.code, card.language) }} />
                </pre>
              )}

              <div className="mt-5 grid gap-2">
                {card.order.map((optionIndex, slot) => {
                  const option = card.question.options[optionIndex];
                  const isAnswer = optionIndex === card.question.answer;
                  const state =
                    picked === null ? "idle" : isAnswer ? "right" : slot === picked ? "wrong" : "muted";
                  return (
                    <button
                      key={slot}
                      onClick={() => choose(slot)}
                      disabled={picked !== null}
                      className={`flex items-start gap-3 rounded-[3px] border px-4 py-3 text-left transition-colors ${
                        state === "right"
                          ? "border-pass bg-pass/10"
                          : state === "wrong"
                            ? "border-crimson bg-crimson/10"
                            : state === "muted"
                              ? "border-line opacity-50"
                              : "border-line bg-panel hover:border-line-strong"
                      }`}
                    >
                      <span className="kbd mt-0.5 shrink-0">{slot + 1}</span>
                      <span className={`whitespace-pre-wrap ${card.question.code ? "font-mono text-[13.5px]" : "text-[14px]"}`}>
                        {option}
                      </span>
                      {state === "right" && <CheckIcon size={16} className="ml-auto shrink-0 text-pass" />}
                      {state === "wrong" && <CrossIcon size={16} className="ml-auto shrink-0 text-crimson" />}
                    </button>
                  );
                })}
              </div>

              {picked !== null && (
                <div
                  className={`rise mt-5 border-l-2 pl-4 ${correct ? "border-snow" : "border-crimson"}`}
                >
                  <div className={`text-[14px] font-semibold ${correct ? "text-pass" : "text-crimson-soft"}`}>
                    {correct ? (card.retry ? "Got it this time." : `Right, +${XP_PER_CORRECT} XP`) : "Not quite. You'll get it again at the end."}
                  </div>
                  <p className="mt-1 text-[13.5px] text-mute">{card.question.explanation}</p>
                  <button className="btn btn-primary mt-3" onClick={advance} autoFocus>
                    Continue <span className="kbd border-current opacity-60">Enter</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
