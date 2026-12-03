import { loadCourseIndex, loadLesson, loadManifest, type ReviewQuestion } from "../courses";
import { today } from "../lib/dates";
import { lessonKey, type Progress } from "../state/progress";

export interface PoolItem {
  courseId: string;
  language: string;
  lessonId: string;
  lessonTitle: string;
  question: ReviewQuestion;
}

export interface SessionCard extends PoolItem {
  /** Display order of the options, as indices into question.options. */
  order: number[];
  retry: boolean;
}

export const SESSION_SIZE = 8;
export const XP_PER_CORRECT = 2;
export const XP_SESSION_BONUS = 5;

/** Every review question from lessons the learner has completed. */
export async function loadReviewPool(completed: Progress["completed"]): Promise<PoolItem[]> {
  const index = await loadCourseIndex();
  const pools = await Promise.all(
    index.courses.map(async (course) => {
      const manifest = await loadManifest(course.id);
      const ids = manifest.modules.flatMap((m) => m.lessons).filter((id) => completed[lessonKey(course.id, id)]);
      const lessons = await Promise.all(ids.map((id) => loadLesson(course.id, id)));
      return lessons.flatMap((lesson) =>
        (lesson.review ?? []).map((question) => ({
          courseId: course.id,
          language: manifest.language,
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          question,
        })),
      );
    }),
  );
  return pools.flat();
}

export const cardKey = (item: PoolItem) => `${item.courseId}/${item.question.id}`;

export function dueItems(pool: PoolItem[], reviews: Progress["reviews"]) {
  const day = today();
  return pool.filter((item) => {
    const card = reviews[cardKey(item)];
    return !card || card.due <= day;
  });
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Due cards first (most overdue, weakest first); topped up with extra practice if few are due. */
export function buildSession(pool: PoolItem[], reviews: Progress["reviews"]): SessionCard[] {
  const due = dueItems(pool, reviews).sort((a, b) => {
    const ca = reviews[cardKey(a)];
    const cb = reviews[cardKey(b)];
    return (ca?.due ?? "").localeCompare(cb?.due ?? "") || (ca?.box ?? 0) - (cb?.box ?? 0);
  });
  let picked = shuffle(due.slice(0, SESSION_SIZE));
  if (picked.length < 4) {
    const extra = shuffle(pool.filter((item) => !picked.includes(item))).slice(0, 5 - picked.length);
    picked = [...picked, ...extra];
  }
  return picked.map((item) => ({ ...item, order: shuffle(item.question.options.map((_, i) => i)), retry: false }));
}
