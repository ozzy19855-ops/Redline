import type { LessonValidation } from "../courses";
import { checkForbidden, checkStdout } from "../grading/checks";
import { getRunner, type RunnerType, type TestResult } from "../runners";
import type { ExamAttempt } from "../state/progress";

export interface ExamQuestion {
  id: string;
  topic: string;
  type: "practical" | "debug";
  title: string;
  prompt: string;
  starterCode: string;
  solutionCode: string;
  validation: LessonValidation;
}

export interface ExamBank {
  title: string;
  timeLimitSeconds: number;
  questionsPerAttempt: number;
  passPercent: number;
  pool: ExamQuestion[];
}

const cache = new Map<string, Promise<ExamBank | null>>();

export function loadExam(courseId: string) {
  let entry = cache.get(courseId);
  if (!entry) {
    entry = fetch(`${import.meta.env.BASE_URL}courses/${courseId}/exam.json`).then((r) => (r.ok ? r.json() : null));
    entry.catch(() => cache.delete(courseId));
    cache.set(courseId, entry);
  }
  return entry;
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Picks a fresh random set: different topics where possible, avoiding the
 * questions from the previous attempt, and mixing practical and debugging tasks.
 */
export function pickQuestions(bank: ExamBank, history: ExamAttempt[]) {
  const recent = new Set(history.at(-1)?.questionIds ?? []);
  const fresh = shuffle(bank.pool.filter((q) => !recent.has(q.id)));
  const reused = shuffle(bank.pool.filter((q) => recent.has(q.id)));
  const picked: ExamQuestion[] = [];
  const topics = new Set<string>();
  for (const q of [...fresh, ...reused]) {
    if (picked.length === bank.questionsPerAttempt) break;
    if (topics.has(q.topic)) continue;
    picked.push(q);
    topics.add(q.topic);
  }
  for (const q of [...fresh, ...reused]) {
    if (picked.length === bank.questionsPerAttempt) break;
    if (!picked.includes(q)) picked.push(q);
  }
  if (!picked.some((q) => q.type === "debug")) {
    const swap = fresh.find((q) => q.type === "debug" && !picked.includes(q));
    if (swap) picked[picked.length - 1] = swap;
  }
  return shuffle(picked).map((q) => q.id);
}

export interface QuestionMark {
  id: string;
  passed: boolean;
  results: TestResult[];
}

/** Grades a code answer with the same hidden tests and checks as lessons. */
export async function gradeCodeAnswer(code: string, question: ExamQuestion, language: string, runnerType: RunnerType): Promise<QuestionMark> {
  const runner = getRunner(runnerType);
  const v = question.validation;
  const forbidden = checkForbidden(code, language, v.forbiddenPatterns);
  const result = await runner.exec({
    code,
    mode: "grade",
    testCode: v.testCode,
    setup: v.setup,
    strict: v.strictOutput,
    stdinLines: v.stdin ?? [],
    onOutput: () => {},
    onInput: async () => null,
  });
  const results = [...forbidden, ...result.tests];
  const out = result.error ? null : checkStdout(result.stdout, v.expectedStdout, v.strictOutput);
  if (out) results.push(out);
  const passed = !result.error && results.length > 0 && results.every((r) => r.passed);
  return { id: question.id, passed, results };
}

export const formatClock = (ms: number) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};
