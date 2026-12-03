import { useSyncExternalStore } from "react";
import { kv } from "../lib/kv";
import { desktop, isTauri } from "../lib/platform";
import { addDays, dayDiff, today } from "../lib/dates";

export interface ReviewCard {
  box: number;
  due: string;
}

export interface ExamAttempt {
  at: number;
  score: number;
  passed: boolean;
  questionIds: string[];
}

export interface ActiveExam {
  attempt: number;
  questionIds: string[];
  startedAt: number;
  deadline: number;
  drafts: Record<string, string>;
}

export interface ExamRecord {
  attemptsUsed: number;
  needsReview: boolean;
  history: ExamAttempt[];
  active: ActiveExam | null;
}

export interface Certificate {
  at: number;
  score: number;
  courseTitle: string;
}

export const MAX_EXAM_ATTEMPTS = 2;

export interface Progress {
  version: 1;
  updatedAt: number;
  completed: Record<string, { at: number; xp: number }>;
  drafts: Record<string, { code: string; at: number }>;
  hints: Record<string, number>;
  badges: Record<string, { at: number; title: string }>;
  /** XP from reviews and practice; lesson XP lives in `completed`. */
  bonusXp: number;
  /** XP earned per local day (YYYY-MM-DD). */
  history: Record<string, number>;
  /** `lastDay` is the last day the daily goal was met. */
  streak: { current: number; best: number; lastDay: string | null; freezes: number; frozenDays: string[] };
  reviews: Record<string, ReviewCard>;
  sandbox: { code: string; at: number };
  sandboxBlocks: { code: string; at: number };
  /** Scratchpads for the other text languages, keyed by language id. */
  sandboxFiles: Record<string, { code: string; at: number }>;
  settings: {
    fontSize: number;
    dailyGoal: number;
    reminder: { enabled: boolean; time: string };
  };
  lastReminder: string | null;
  exams: Record<string, ExamRecord>;
  certificates: Record<string, Certificate>;
  learnerName: string;
}

export interface ExportFile {
  app: "redline";
  format: 1;
  exportedAt: string;
  progress: Progress;
}

const STORAGE_KEY = "progress";
export const SANDBOX_STARTER = 'name = input("What is your name? ")\nprint(f"Hello, {name}! Welcome to the sandbox.")\n';
export const BLOCKS_SANDBOX_STARTER = JSON.stringify({
  blocks: {
    languageVersion: 0,
    blocks: [
      {
        type: "event_whenflagclicked",
        x: 40,
        y: 40,
        next: { block: { type: "looks_sayforsecs", inputs: { MESSAGE: { shadow: { type: "text", fields: { TEXT: "Let's build something!" } } }, SECS: { shadow: { type: "math_number", fields: { NUM: 2 } } } } } },
      },
    ],
  },
});
export const FONT_SIZES = [13, 15, 17, 19];
export const DAILY_GOALS = [
  { xp: 10, label: "Casual" },
  { xp: 20, label: "Regular" },
  { xp: 30, label: "Serious" },
  { xp: 50, label: "Intense" },
];
export const MAX_FREEZES = 2;
/** Days until a review card is due again, indexed by box. */
const REVIEW_INTERVALS = [0, 1, 3, 7, 14, 30];
const HISTORY_DAYS = 120;

const empty = (): Progress => ({
  version: 1,
  updatedAt: 0,
  completed: {},
  drafts: {},
  hints: {},
  badges: {},
  bonusXp: 0,
  history: {},
  streak: { current: 0, best: 0, lastDay: null, freezes: 0, frozenDays: [] },
  reviews: {},
  sandbox: { code: SANDBOX_STARTER, at: 0 },
  sandboxBlocks: { code: BLOCKS_SANDBOX_STARTER, at: 0 },
  sandboxFiles: {},
  settings: { fontSize: 15, dailyGoal: 20, reminder: { enabled: false, time: "18:00" } },
  lastReminder: null,
  exams: {},
  certificates: {},
  learnerName: "",
});

export const emptyExam = (): ExamRecord => ({ attemptsUsed: 0, needsReview: false, history: [], active: null });

export const lessonKey = (courseId: string, lessonId: string) => `${courseId}/${lessonId}`;

export const totalXp = (p: Progress) => Object.values(p.completed).reduce((sum, c) => sum + c.xp, 0) + p.bonusXp;
export const todayXp = (p: Progress) => p.history[today()] ?? 0;
export const goalMetToday = (p: Progress) => todayXp(p) >= p.settings.dailyGoal;

/**
 * The streak as it stands right now. A missed day doesn't break it while
 * enough freezes remain to cover the gap.
 */
export function liveStreak(p: Progress) {
  const { lastDay, current, freezes } = p.streak;
  if (!lastDay) return 0;
  const missed = dayDiff(lastDay, today()) - 1;
  return missed <= 0 || missed <= freezes ? current : 0;
}

/** Freezes that would be spent if today's goal were met now. */
export function pendingFreezeUse(p: Progress) {
  const { lastDay, freezes } = p.streak;
  if (!lastDay) return 0;
  const missed = dayDiff(lastDay, today()) - 1;
  return missed > 0 && missed <= freezes ? missed : 0;
}

function sanitize(raw: unknown): Progress {
  const base = empty();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<Progress>;
  const obj = <T>(v: T | undefined, fallback: T): T => (v && typeof v === "object" ? v : fallback);
  const settings = obj(r.settings, base.settings);
  const streak = { ...base.streak, ...obj(r.streak, base.streak) };
  if (!Array.isArray(streak.frozenDays)) streak.frozenDays = [];
  return {
    version: 1,
    updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : 0,
    completed: obj(r.completed, base.completed),
    drafts: obj(r.drafts, base.drafts),
    hints: obj(r.hints, base.hints),
    badges: obj(r.badges, base.badges),
    bonusXp: typeof r.bonusXp === "number" ? r.bonusXp : 0,
    history: obj(r.history, base.history),
    streak,
    reviews: obj(r.reviews, base.reviews),
    sandbox: { ...base.sandbox, ...obj(r.sandbox, base.sandbox) },
    sandboxBlocks: { ...base.sandboxBlocks, ...obj(r.sandboxBlocks, base.sandboxBlocks) },
    sandboxFiles: Object.fromEntries(
      Object.entries(obj(r.sandboxFiles, base.sandboxFiles)).filter(
        ([, v]) => v && typeof v === "object" && typeof (v as { code?: unknown }).code === "string",
      ),
    ) as Progress["sandboxFiles"],
    settings: {
      ...base.settings,
      ...settings,
      reminder: { ...base.settings.reminder, ...obj(settings.reminder, base.settings.reminder) },
    },
    lastReminder: typeof r.lastReminder === "string" ? r.lastReminder : null,
    exams: obj(r.exams, base.exams),
    certificates: obj(r.certificates, base.certificates),
    learnerName: typeof r.learnerName === "string" ? r.learnerName : "",
  };
}

function newer<T extends { at: number }>(a: Record<string, T>, b: Record<string, T>) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) if (!out[k] || v.at > out[k].at) out[k] = v;
  return out;
}

/** Combines two progress files without losing work from either device. */
export function mergeProgress(local: Progress, incoming: Progress): Progress {
  const hints = { ...local.hints };
  for (const [k, v] of Object.entries(incoming.hints)) hints[k] = Math.max(hints[k] ?? 0, v);
  const history = { ...local.history };
  for (const [k, v] of Object.entries(incoming.history)) history[k] = Math.max(history[k] ?? 0, v);
  const reviews = { ...local.reviews };
  for (const [k, v] of Object.entries(incoming.reviews)) {
    const mine = reviews[k];
    if (!mine || v.box > mine.box || (v.box === mine.box && v.due > mine.due)) reviews[k] = v;
  }
  const streak =
    (incoming.streak.lastDay ?? "") > (local.streak.lastDay ?? "") ? { ...incoming.streak } : { ...local.streak };
  streak.best = Math.max(local.streak.best, incoming.streak.best, streak.current);
  const latest = incoming.updatedAt > local.updatedAt ? incoming : local;
  return {
    version: 1,
    updatedAt: Date.now(),
    completed: newer(incoming.completed, local.completed),
    drafts: newer(local.drafts, incoming.drafts),
    hints,
    badges: newer(incoming.badges, local.badges),
    bonusXp: Math.max(local.bonusXp, incoming.bonusXp),
    history,
    streak,
    reviews,
    sandbox: incoming.sandbox.at > local.sandbox.at ? incoming.sandbox : local.sandbox,
    sandboxBlocks: incoming.sandboxBlocks.at > local.sandboxBlocks.at ? incoming.sandboxBlocks : local.sandboxBlocks,
    sandboxFiles: Object.fromEntries(
      [...new Set([...Object.keys(local.sandboxFiles), ...Object.keys(incoming.sandboxFiles)])].map((k) => {
        const a = local.sandboxFiles[k];
        const b = incoming.sandboxFiles[k];
        return [k, !a ? b : !b ? a : b.at > a.at ? b : a];
      }),
    ),
    settings: latest.settings,
    lastReminder: latest.lastReminder,
    exams: mergeExams(local.exams, incoming.exams),
    certificates: mergeCertificates(local.certificates, incoming.certificates),
    learnerName: latest.learnerName || local.learnerName || incoming.learnerName,
  };
}

function mergeExams(a: Record<string, ExamRecord>, b: Record<string, ExamRecord>) {
  const out = { ...a };
  for (const [course, rec] of Object.entries(b)) {
    const mine = out[course];
    if (!mine || rec.history.length > mine.history.length) out[course] = rec;
  }
  return out;
}

function mergeCertificates(a: Record<string, Certificate>, b: Record<string, Certificate>) {
  const out = { ...a };
  for (const [course, cert] of Object.entries(b)) {
    if (!out[course] || cert.score > out[course].score) out[course] = cert;
  }
  return out;
}

function prune(history: Record<string, number>) {
  const cutoff = addDays(today(), -HISTORY_DAYS);
  return Object.fromEntries(Object.entries(history).filter(([day]) => day >= cutoff));
}

/** Extends the streak for today, spending freezes to cover missed days. */
function extendStreak(p: Progress): { next: Progress; freezeEarned: boolean } {
  const day = today();
  const old = p.streak;
  const gap = old.lastDay ? dayDiff(old.lastDay, day) : Infinity;
  const missed = gap - 1;
  let { current, freezes } = old;
  let frozenDays = old.frozenDays;
  if (gap === 1) current += 1;
  else if (Number.isFinite(gap) && missed <= freezes) {
    freezes -= missed;
    frozenDays = [...frozenDays, ...Array.from({ length: missed }, (_, i) => addDays(old.lastDay!, i + 1))].slice(-30);
    current += 1;
  } else current = 1;
  let freezeEarned = false;
  if (current % 7 === 0 && freezes < MAX_FREEZES) {
    freezes += 1;
    freezeEarned = true;
  }
  return {
    next: { ...p, streak: { current, best: Math.max(old.best, current), lastDay: day, freezes, frozenDays } },
    freezeEarned,
  };
}

/** Applies XP for today and extends the streak the moment the daily goal is reached. */
function withXp(p: Progress, amount: number): { next: Progress; streakExtended: boolean; freezeEarned: boolean } {
  const day = today();
  const before = p.history[day] ?? 0;
  const next: Progress = { ...p, history: prune({ ...p.history, [day]: before + amount }) };
  if (before + amount >= p.settings.dailyGoal && p.streak.lastDay !== day) {
    return { ...extendStreak(next), streakExtended: true };
  }
  return { next, streakExtended: false, freezeEarned: false };
}

/* ---------- store ---------- */

let state: Progress = empty();
let loaded = false;
const listeners = new Set<() => void>();
let saveTimer: number | undefined;
let backupTimer: number | undefined;

const writeNow = () => {
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  void kv.set(STORAGE_KEY, state).catch(() => {});
};

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => saveTimer !== undefined && writeNow());
  document.addEventListener("visibilitychange", () => document.hidden && saveTimer !== undefined && writeNow());
}

/** Milestones are written straight away; keystroke-level changes are batched. */
function persist(immediate: boolean) {
  window.clearTimeout(saveTimer);
  if (immediate) writeNow();
  else saveTimer = window.setTimeout(writeNow, 300);
  if (isTauri) {
    window.clearTimeout(backupTimer);
    backupTimer = window.setTimeout(() => void desktop.saveBackup(JSON.stringify(state)).catch(() => {}), 1500);
  }
}

function commit(next: Progress, notify = true) {
  state = { ...next, updatedAt: Date.now() };
  persist(notify);
  if (notify) for (const l of listeners) l();
}

export async function initProgress() {
  if (loaded) return;
  let local: Progress | null = null;
  try {
    const stored = await kv.get<Progress>(STORAGE_KEY);
    if (stored) local = sanitize(stored);
  } catch {
    /* IndexedDB blocked (private mode); keep in-memory state */
  }
  if (isTauri) {
    try {
      const backup = await desktop.loadBackup();
      if (backup) {
        const fromDisk = sanitize(JSON.parse(backup));
        if (!local || fromDisk.updatedAt > local.updatedAt) local = fromDisk;
      }
    } catch {
      /* no usable backup */
    }
  }
  state = local ?? empty();
  loaded = true;
  for (const l of listeners) l();
}

export interface XpResult {
  streakExtended: boolean;
  freezeEarned: boolean;
}

export const progress = {
  get: () => state,

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },

  /** Drafts change on every keystroke, so they are saved without re-rendering subscribers. */
  saveDraft(key: string, code: string) {
    commit({ ...state, drafts: { ...state.drafts, [key]: { code, at: Date.now() } } }, false);
  },

  clearDraft(key: string) {
    const drafts = { ...state.drafts };
    delete drafts[key];
    commit({ ...state, drafts }, false);
  },

  saveSandbox(code: string) {
    commit({ ...state, sandbox: { code, at: Date.now() } }, false);
  },

  saveSandboxFile(language: string, code: string) {
    commit({ ...state, sandboxFiles: { ...state.sandboxFiles, [language]: { code, at: Date.now() } } }, false);
  },

  saveBlocksSandbox(code: string) {
    commit({ ...state, sandboxBlocks: { code, at: Date.now() } }, false);
  },

  revealHint(key: string, total: number) {
    const shown = Math.min(total, (state.hints[key] ?? 0) + 1);
    commit({ ...state, hints: { ...state.hints, [key]: shown } });
  },

  /** Marks a lesson complete. Returns the badge title if this completion finished its module. */
  completeLesson(
    courseId: string,
    lessonId: string,
    xp: number,
    module?: { id: string; badge?: string; title: string; lessons: string[] },
  ) {
    const key = lessonKey(courseId, lessonId);
    const firstTime = !state.completed[key];
    const completed = firstTime ? { ...state.completed, [key]: { at: Date.now(), xp } } : state.completed;
    let badge: string | null = null;
    let next: Progress = { ...state, completed };
    if (module) {
      const badgeKey = `${courseId}/${module.id}`;
      const done = module.lessons.every((l) => completed[lessonKey(courseId, l)]);
      if (done && !next.badges[badgeKey]) {
        badge = module.title;
        next = { ...next, badges: { ...next.badges, [badgeKey]: { at: Date.now(), title: badge } } };
      }
    }
    const result = withXp(next, firstTime ? xp : 0);
    next = result.next;
    let freezeEarned = result.freezeEarned;
    if (badge && next.streak.freezes < MAX_FREEZES) {
      next = { ...next, streak: { ...next.streak, freezes: next.streak.freezes + 1 } };
      freezeEarned = true;
    }
    commit(next);
    return { firstTime, badge, streakExtended: result.streakExtended, freezeEarned };
  },

  /** Records a review answer and schedules the card's next appearance. */
  answerReview(questionId: string, correct: boolean, xp: number): XpResult {
    const card = state.reviews[questionId];
    const box = correct ? Math.min((card?.box ?? 0) + 1, REVIEW_INTERVALS.length - 1) : 0;
    const due = addDays(today(), REVIEW_INTERVALS[box]);
    const { next, streakExtended, freezeEarned } = withXp(
      { ...state, bonusXp: state.bonusXp + xp, reviews: { ...state.reviews, [questionId]: { box, due } } },
      xp,
    );
    commit(next);
    return { streakExtended, freezeEarned };
  },

  awardBonus(xp: number): XpResult {
    const { next, streakExtended, freezeEarned } = withXp({ ...state, bonusXp: state.bonusXp + xp }, xp);
    commit(next);
    return { streakExtended, freezeEarned };
  },

  setFontSize(fontSize: number) {
    commit({ ...state, settings: { ...state.settings, fontSize } });
  },

  setDailyGoal(dailyGoal: number) {
    commit(withXp({ ...state, settings: { ...state.settings, dailyGoal } }, 0).next);
  },

  setReminder(reminder: Partial<Progress["settings"]["reminder"]>) {
    commit({ ...state, settings: { ...state.settings, reminder: { ...state.settings.reminder, ...reminder } } });
  },

  markReminded(day: string) {
    commit({ ...state, lastReminder: day }, false);
  },

  setLearnerName(learnerName: string) {
    commit({ ...state, learnerName: learnerName.slice(0, 60) });
  },

  startExam(courseId: string, questionIds: string[], limitSeconds: number) {
    const rec = state.exams[courseId] ?? emptyExam();
    if (rec.active) return rec.active;
    if (rec.needsReview || rec.attemptsUsed >= MAX_EXAM_ATTEMPTS) return null;
    const now = Date.now();
    const active: ActiveExam = {
      attempt: rec.attemptsUsed + 1,
      questionIds,
      startedAt: now,
      deadline: now + limitSeconds * 1000,
      drafts: {},
    };
    commit({ ...state, exams: { ...state.exams, [courseId]: { ...rec, active } } });
    return active;
  },

  saveExamDraft(courseId: string, questionId: string, code: string) {
    const rec = state.exams[courseId];
    if (!rec?.active) return;
    const active = { ...rec.active, drafts: { ...rec.active.drafts, [questionId]: code } };
    commit({ ...state, exams: { ...state.exams, [courseId]: { ...rec, active } } }, false);
  },

  /** Records a finished attempt; a pass earns the course certificate. */
  finishExam(courseId: string, score: number, passed: boolean, courseTitle: string) {
    const rec = state.exams[courseId] ?? emptyExam();
    const attemptsUsed = rec.attemptsUsed + 1;
    const entry: ExamAttempt = { at: Date.now(), score, passed, questionIds: rec.active?.questionIds ?? [] };
    const next: ExamRecord = {
      attemptsUsed,
      needsReview: !passed && attemptsUsed >= MAX_EXAM_ATTEMPTS,
      history: [...rec.history, entry],
      active: null,
    };
    let certificates = state.certificates;
    if (passed && (!certificates[courseId] || score > certificates[courseId].score)) {
      certificates = { ...certificates, [courseId]: { at: Date.now(), score, courseTitle } };
    }
    commit({ ...state, exams: { ...state.exams, [courseId]: next }, certificates });
    return next;
  },

  /** A completed review session unlocks a fresh pair of exam attempts. */
  unlockExamRetakes() {
    const locked = Object.entries(state.exams).filter(([, rec]) => rec.needsReview);
    if (!locked.length) return [];
    const exams = { ...state.exams };
    for (const [course, rec] of locked) exams[course] = { ...rec, needsReview: false, attemptsUsed: 0 };
    commit({ ...state, exams });
    return locked.map(([course]) => course);
  },

  exportFile(): ExportFile {
    return { app: "redline", format: 1, exportedAt: new Date().toISOString(), progress: state };
  },

  importFile(text: string) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("That file isn't valid JSON.");
    }
    const file = parsed as Partial<ExportFile>;
    if (file?.app !== "redline" || file.format !== 1 || !file.progress) {
      throw new Error("That file isn't a Redline progress export.");
    }
    const merged = mergeProgress(state, sanitize(file.progress));
    commit(merged);
    return { lessons: Object.keys(merged.completed).length };
  },
};

export function useProgress<T>(selector: (p: Progress) => T): T {
  return useSyncExternalStore(progress.subscribe, () => selector(state));
}

export const useProgressReady = () => useSyncExternalStore(progress.subscribe, () => loaded);
