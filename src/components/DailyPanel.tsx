import { useState } from "react";
import { useAsync } from "../hooks/useAsync";
import { addDays, today, weekdayShort } from "../lib/dates";
import { remindersSupported, requestReminderPermission } from "../lib/reminders";
import { isTauri } from "../lib/platform";
import { href } from "../lib/router";
import { dueItems, loadReviewPool } from "../review/session";
import {
  DAILY_GOALS,
  MAX_FREEZES,
  liveStreak,
  pendingFreezeUse,
  progress,
  todayXp,
  useProgress,
} from "../state/progress";

function WeekStrip() {
  const history = useProgress((p) => p.history);
  const goal = useProgress((p) => p.settings.dailyGoal);
  const frozen = useProgress((p) => p.streak.frozenDays);
  const day = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6));
  return (
    <div className="flex items-end gap-1" aria-label="Last 7 days">
      {days.map((d) => {
        const met = (history[d] ?? 0) >= goal;
        const iced = frozen.includes(d);
        return (
          <div key={d} className="flex flex-col items-center gap-1" title={met ? `${d}: goal hit` : iced ? `${d}: saved by a freeze` : d}>
            <span className={`block h-[3px] w-5 ${met ? "bg-crimson" : iced ? "bg-snow" : "bg-line"}`} />
            <span className={`text-[11px] ${d === day ? "text-snow" : "text-dim"}`}>{weekdayShort(d)}</span>
          </div>
        );
      })}
    </div>
  );
}

function ReminderSettings() {
  const reminder = useProgress((p) => p.settings.reminder);
  const [denied, setDenied] = useState(false);
  if (!remindersSupported) return null;

  const toggle = async () => {
    if (reminder.enabled) return progress.setReminder({ enabled: false });
    const ok = await requestReminderPermission().catch(() => false);
    setDenied(!ok);
    if (ok) progress.setReminder({ enabled: true });
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-[13px] text-mute">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={reminder.enabled} onChange={() => void toggle()} className="accent-[var(--color-crimson)]" />
        Remind me at
      </label>
      <input
        type="time"
        value={reminder.time}
        onChange={(e) => e.target.value && progress.setReminder({ time: e.target.value })}
        className="num rounded-[3px] border border-line-strong bg-ink px-1.5 py-0.5 text-[13px] text-snow"
      />
      {denied && <span className="w-full text-crimson">Notifications are blocked. Allow them in your system settings.</span>}
      {reminder.enabled && !denied && <span className="text-dim">(only if you haven't hit your goal{isTauri ? ", and Redline is open" : ""})</span>}
    </div>
  );
}

export function DailyPanel() {
  const xpToday = useProgress(todayXp);
  const goal = useProgress((p) => p.settings.dailyGoal);
  const streak = useProgress(liveStreak);
  const best = useProgress((p) => p.streak.best);
  const freezes = useProgress((p) => p.streak.freezes);
  const freezeUse = useProgress(pendingFreezeUse);
  const completed = useProgress((p) => p.completed);
  const reviews = useProgress((p) => p.reviews);
  const pool = useAsync(() => loadReviewPool(completed), [completed]);
  const due = pool.data ? dueItems(pool.data, reviews).length : 0;
  const pct = Math.min(100, (xpToday / goal) * 100);

  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 className="text-[15px] font-semibold">Today</h2>
          <p className="num mt-1 text-[14px] text-mute">
            <span className="text-snow">{Math.min(xpToday, goal)}</span> of{" "}
            <select
              value={goal}
              onChange={(e) => progress.setDailyGoal(Number(e.target.value))}
              className="num cursor-pointer appearance-none border-b border-dotted border-line-strong bg-transparent text-snow"
              aria-label="Daily goal"
            >
              {DAILY_GOALS.map((g) => (
                <option key={g.xp} value={g.xp}>
                  {g.xp}
                </option>
              ))}
            </select>{" "}
            XP
          </p>
        </div>
        <WeekStrip />
      </div>
      <div className="mt-3 h-[3px] bg-line">
        <div className="h-full bg-crimson transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="num mt-4 flex flex-wrap items-baseline gap-x-8 gap-y-2 text-[14px] text-mute">
        <span>
          <span className="text-snow">{streak}</span> day streak{best > streak ? `, best ${best}` : ""}
        </span>
        <span title={`You can hold ${MAX_FREEZES}. A freeze covers one missed day.`}>
          <span className="text-snow">{freezes}</span> {freezes === 1 ? "freeze" : "freezes"}
        </span>
        <a href={href.review()} className="text-snow underline decoration-line-strong underline-offset-4 hover:decoration-crimson">
          {pool.data?.length ? (due ? `Review ${due} ${due === 1 ? "question" : "questions"}` : "Review") : "Review"}
        </a>
      </div>
      {freezeUse > 0 && (
        <p className="mt-2 text-[13px] text-crimson">
          You missed {freezeUse === 1 ? "a day" : `${freezeUse} days`}. Hit today's goal and {freezeUse === 1 ? "a freeze" : "your freezes"} will keep your streak.
        </p>
      )}
      <div className="mt-4">
        <ReminderSettings />
      </div>
    </section>
  );
}
