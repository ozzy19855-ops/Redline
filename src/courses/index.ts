import type { CourseIndex, CourseManifest, Lesson } from "./types";

export type * from "./types";

const base = import.meta.env.BASE_URL;
const cache = new Map<string, Promise<unknown>>();

function load<T>(path: string): Promise<T> {
  let entry = cache.get(path) as Promise<T> | undefined;
  if (!entry) {
    entry = fetch(`${base}${path}`).then((res) => {
      if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`);
      return res.json() as Promise<T>;
    });
    entry.catch(() => cache.delete(path));
    cache.set(path, entry);
  }
  return entry;
}

export const loadCourseIndex = () => load<CourseIndex>("courses/index.json");

export const loadManifest = (courseId: string) => load<CourseManifest>(`courses/${courseId}/manifest.json`);

export const loadLesson = (courseId: string, lessonId: string) =>
  load<Lesson>(`courses/${courseId}/lessons/${lessonId}.json`);

export function lessonOrder(manifest: CourseManifest) {
  return manifest.modules.flatMap((m) => m.lessons.map((lessonId) => ({ moduleId: m.id, lessonId })));
}

export function neighbours(manifest: CourseManifest, lessonId: string) {
  const order = lessonOrder(manifest);
  const i = order.findIndex((l) => l.lessonId === lessonId);
  return { prev: order[i - 1]?.lessonId ?? null, next: order[i + 1]?.lessonId ?? null };
}

export function moduleOf(manifest: CourseManifest, lessonId: string) {
  return manifest.modules.find((m) => m.lessons.includes(lessonId)) ?? null;
}

/** A lesson opens once the one before it is complete; finished lessons always stay open. */
export function isUnlocked(manifest: CourseManifest, lessonId: string, completed: Record<string, unknown>) {
  const order = lessonOrder(manifest);
  const i = order.findIndex((l) => l.lessonId === lessonId);
  if (i <= 0) return i === 0;
  const done = (id: string) => Boolean(completed[`${manifest.id}/${id}`]);
  return done(lessonId) || done(order[i - 1].lessonId);
}

/** The lesson a learner should be on: the first one not yet completed. */
export function frontier(manifest: CourseManifest, completed: Record<string, unknown>) {
  const order = lessonOrder(manifest);
  return (order.find((l) => !completed[`${manifest.id}/${l.lessonId}`]) ?? order[order.length - 1])?.lessonId ?? null;
}
