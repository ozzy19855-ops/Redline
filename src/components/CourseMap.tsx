import { isUnlocked, loadLesson, type CourseManifest } from "../courses";
import { useAsync } from "../hooks/useAsync";
import { href } from "../lib/router";
import { lessonKey, useProgress } from "../state/progress";
import { CheckIcon, LockIcon } from "./Icons";

export function CourseMap({ manifest, currentLessonId }: { manifest: CourseManifest; currentLessonId: string }) {
  const completed = useProgress((p) => p.completed);
  const badges = useProgress((p) => p.badges);
  const titles = useAsync(
    async () =>
      new Map(
        (await Promise.all(manifest.modules.flatMap((m) => m.lessons.map((id) => loadLesson(manifest.id, id))))).map((l) => [
          l.id,
          l.title,
        ]),
      ),
    [manifest],
  );
  let n = 0;

  return (
    <div className="h-full overflow-y-auto px-3 py-3">
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
        {manifest.modules.map((mod, mi) => {
          const earned = badges[`${manifest.id}/${mod.id}`];
          const done = mod.lessons.filter((l) => completed[lessonKey(manifest.id, l)]).length;
          return (
            <section key={mod.id}>
              <header className="flex items-baseline justify-between border-b border-line px-3 pb-1.5">
                <div className="truncate text-[14px] font-semibold">
                  {mi + 1}. {mod.title}
                </div>
                <span className={`num text-[12px] ${earned ? "text-crimson" : "text-mute"}`}>
                  {done} of {mod.lessons.length}
                </span>
              </header>
              <ol>
                {mod.lessons.map((lessonId) => {
                  n += 1;
                  const isDone = Boolean(completed[lessonKey(manifest.id, lessonId)]);
                  const isCurrent = lessonId === currentLessonId;
                  const locked = !isUnlocked(manifest, lessonId, completed);
                  const badge = (
                    <span
                      className={`num w-5 shrink-0 text-right text-[12px] ${isDone ? "text-crimson" : isCurrent ? "text-snow" : "text-dim"}`}
                    >
                      {isDone ? <CheckIcon size={12} strokeWidth={2.5} className="ml-auto" /> : locked ? <LockIcon size={11} className="ml-auto" /> : n}
                    </span>
                  );
                  const title = <span className="truncate">{titles.data?.get(lessonId) ?? lessonId}</span>;
                  return (
                    <li key={lessonId}>
                      {locked ? (
                        <span
                          className="flex cursor-not-allowed items-center gap-2.5 px-3 py-1.5 text-[13px] text-dim/70"
                          title="Complete the lesson before this one to unlock it"
                        >
                          {badge}
                          {title}
                        </span>
                      ) : (
                        <a
                          href={href.lesson(manifest.id, lessonId)}
                          className={`flex items-center gap-2.5 px-3 py-1.5 text-[13px] transition-colors hover:bg-raised ${
                            isCurrent ? "bg-raised text-snow" : "text-mute"
                          }`}
                        >
                          {badge}
                          {title}
                        </a>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}
