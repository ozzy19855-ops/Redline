import { loadCourseIndex, loadLesson, loadManifest, lessonOrder, type CourseManifest, type CourseSummary } from "../courses";
import { useAsync } from "../hooks/useAsync";
import { href } from "../lib/router";
import { lessonKey, useProgress, type Progress } from "../state/progress";
import { CourseGlyph } from "./Icons";
import { DailyPanel } from "./DailyPanel";
import { ProgressTransfer, TopBar } from "./TopBar";

function courseStats(manifest: CourseManifest, completed: Progress["completed"]) {
  const order = lessonOrder(manifest);
  const done = order.filter((l) => completed[lessonKey(manifest.id, l.lessonId)]).length;
  const nextIndex = order.findIndex((l) => !completed[lessonKey(manifest.id, l.lessonId)]);
  const next = order[nextIndex === -1 ? order.length - 1 : nextIndex];
  return { total: order.length, done, next: next?.lessonId, nextNumber: nextIndex === -1 ? order.length : nextIndex + 1 };
}

function Line({ pct, weight = 2 }: { pct: number; weight?: number }) {
  return (
    <div className="bg-line" style={{ height: weight }}>
      <div className="h-full bg-crimson" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Resume({ summary, manifest, completed }: { summary: CourseSummary; manifest: CourseManifest; completed: Progress["completed"] }) {
  const stats = courseStats(manifest, completed);
  const lesson = useAsync(() => (stats.next ? loadLesson(summary.id, stats.next) : Promise.resolve(null)), [summary.id, stats.next]);
  const finished = stats.done === stats.total;
  const started = stats.done > 0;
  return (
    <a href={href.lesson(summary.id, stats.next)} className="group block">
      <p className="text-[14px] text-mute">
        {finished ? `${summary.title}, all ${stats.total} lessons done` : `${summary.title}, lesson ${stats.nextNumber} of ${stats.total}`}
      </p>
      <h1 className="mt-1 text-[clamp(28px,4.5vw,44px)] leading-[1.1] font-semibold tracking-[-0.025em]">
        {lesson.data?.title ?? " "}
      </h1>
      <div className="mt-5">
        <Line pct={(stats.done / stats.total) * 100} weight={4} />
      </div>
      <p className="mt-3 text-[14px] font-medium">
        <span className="underline decoration-line-strong underline-offset-4 group-hover:decoration-crimson">
          {finished ? "Go back over it" : started ? "Continue" : "Start"}
        </span>
      </p>
    </a>
  );
}

function CourseRow({ summary, manifest, completed }: { summary: CourseSummary; manifest: CourseManifest | undefined; completed: Progress["completed"] }) {
  const stats = manifest ? courseStats(manifest, completed) : null;
  const certificate = useProgress((p) => p.certificates[summary.id]);
  const finished = Boolean(stats && stats.done === stats.total);
  const pct = stats ? (stats.done / stats.total) * 100 : 0;
  return (
    <li className="py-4">
      <div className="flex items-baseline gap-3">
        <span className="translate-y-[3px] text-mute">
          <CourseGlyph icon={summary.icon} size={18} />
        </span>
        <a href={href.lesson(summary.id, stats?.next)} className="text-[17px] font-semibold hover:text-crimson">
          {summary.title}
        </a>
        <span className="num ml-auto text-[13px] text-mute">
          {!stats ? "" : finished ? "Done" : stats.done ? `${stats.done} of ${stats.total}` : `${stats.total} lessons`}
        </span>
        {certificate ? (
          <a href={href.certificate(summary.id)} className="text-[13px] text-snow underline decoration-crimson underline-offset-4">
            Certificate, {certificate.score}%
          </a>
        ) : finished ? (
          <a href={href.exam(summary.id)} className="text-[13px] text-crimson underline underline-offset-4">
            Take the exam
          </a>
        ) : null}
      </div>
      <div className="mt-2.5 pl-[30px]">
        <Line pct={pct} />
      </div>
    </li>
  );
}

const SANDBOXES: [Parameters<typeof href.sandbox>[0] & string, string][] = [
  ["python", "Python"],
  ["javascript", "JavaScript"],
  ["typescript", "TypeScript"],
  ["html", "HTML & CSS"],
  ["sql", "SQL"],
  ["luau", "Luau"],
  ["cpp", "C++"],
  ["rust", "Rust"],
  ["scratch", "Scratch"],
];

export function Hub() {
  const index = useAsync(loadCourseIndex, []);
  const manifests = useAsync(
    async () => (index.data ? Promise.all(index.data.courses.map((c) => loadManifest(c.id))) : []),
    [index.data],
  );
  const completed = useProgress((p) => p.completed);

  const byId = new Map((manifests.data ?? []).map((m) => [m.id, m]));
  const lastActive = Object.entries(completed).sort((a, b) => b[1].at - a[1].at)[0]?.[0].split("/")[0];
  const unfinished = (id: string) => {
    const m = byId.get(id);
    return m ? courseStats(m, completed).done < lessonOrder(m).length : false;
  };
  const current =
    index.data?.courses.find((c) => c.id === lastActive && unfinished(c.id)) ??
    index.data?.courses.find((c) => unfinished(c.id) && Object.keys(completed).some((k) => k.startsWith(`${c.id}/`))) ??
    index.data?.courses.find((c) => c.id === lastActive);
  const currentManifest = current ? byId.get(current.id) : undefined;

  return (
    <div className="flex h-full flex-col">
      <TopBar active="hub" />
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 pt-14 pb-20">
          {current && currentManifest ? (
            <Resume summary={current} manifest={currentManifest} completed={completed} />
          ) : (
            <div>
              <h1 className="text-[clamp(28px,4.5vw,44px)] leading-[1.1] font-semibold tracking-[-0.025em]">Pick a course to start.</h1>
              <p className="mt-3 max-w-lg text-[15px] text-mute">
                New to coding? Start with Scratch, or Python if you want to type real code straight away.
              </p>
            </div>
          )}

          {current && <DailyPanel />}

          <section className="mt-14">
            <h2 className="text-[15px] font-semibold">Courses</h2>
            {index.error && <p className="mt-2 text-[14px] text-crimson">Couldn't load the courses: {index.error}</p>}
            <ul className="mt-1">
              {index.data?.courses.map((c) => (
                <CourseRow key={c.id} summary={c} manifest={byId.get(c.id)} completed={completed} />
              ))}
            </ul>
          </section>

          <section className="mt-14">
            <h2 className="text-[15px] font-semibold">Sandbox</h2>
            <p className="mt-1 text-[14px] text-mute">Write anything, no tasks, no marking.</p>
            <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[14px]">
              {SANDBOXES.map(([id, name]) => (
                <a key={id} href={href.sandbox(id)} className="underline decoration-line-strong underline-offset-4 hover:decoration-crimson">
                  {name}
                </a>
              ))}
            </p>
          </section>

          <section className="mt-14">
            <h2 className="text-[15px] font-semibold">Your progress file</h2>
            <p className="mt-1 text-[14px] text-mute">Export it here, import it on another computer. Imports add to what's there, they don't replace it.</p>
            <div className="mt-3 flex gap-2">
              <ProgressTransfer />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
