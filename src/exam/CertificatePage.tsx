import { loadManifest } from "../courses";
import { useAsync } from "../hooks/useAsync";
import { href } from "../lib/router";
import { progress, useProgress } from "../state/progress";
import { Logo } from "../components/Icons";
import { TopBar } from "../components/TopBar";

export function CertificatePage({ courseId }: { courseId: string }) {
  const cert = useProgress((p) => p.certificates[courseId]);
  const name = useProgress((p) => p.learnerName);
  const manifest = useAsync(() => loadManifest(courseId), [courseId]);

  if (!cert) {
    return (
      <div className="flex h-full flex-col">
        <TopBar active="hub" />
        <div className="grid flex-1 place-items-center text-center">
          <div>
            <p className="text-[14px] text-mute">Pass the final exam to earn this certificate.</p>
            <a href={href.exam(courseId)} className="btn btn-primary mt-4">
              Go to the exam
            </a>
          </div>
        </div>
      </div>
    );
  }

  const date = new Date(cert.at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const modules = manifest.data?.modules.length;
  const lessons = manifest.data?.modules.reduce((n, mod) => n + mod.lessons.length, 0);

  return (
    <div className="flex h-full flex-col">
      <div className="print:hidden">
        <TopBar active="hub">
          <div className="flex items-center gap-2 border-l border-line pl-4">
            <label htmlFor="learner-name" className="text-[13px] text-dim">
              Name on certificate
            </label>
            <input
              id="learner-name"
              value={name}
              onChange={(e) => progress.setLearnerName(e.target.value)}
              placeholder="Your name"
              className="h-8 rounded-[3px] border border-line bg-ink px-2 text-[13px] text-snow outline-none focus:border-line-strong"
            />
            <button className="btn" onClick={() => window.print()}>
              Print
            </button>
          </div>
        </TopBar>
      </div>
      <main className="min-h-0 flex-1 overflow-y-auto bg-ink print:overflow-visible print:bg-white">
        <div className="certificate mx-auto my-10 max-w-3xl rounded-xl border-2 border-crimson bg-panel p-12 text-center print:my-0 print:border-black print:bg-white print:text-black">
          <div className="flex items-center justify-center gap-2">
            <Logo size={28} />
            <span className="text-[15px] font-semibold tracking-tight">Redline</span>
          </div>
          <div className="mt-8 label print:text-black">Certificate of Mastery</div>
          <p className="mt-6 text-[14px] text-mute print:text-black">This certifies that</p>
          <p className="mt-2 text-4xl font-semibold tracking-tight">{name || "Your name"}</p>
          <p className="mt-6 text-[14px] text-mute print:text-black">has completed every lesson and passed the final exam of</p>
          <p className="mt-2 text-2xl font-semibold text-crimson-soft print:text-black">{cert.courseTitle}</p>
          {modules && (
            <p className="mt-2 text-[13px] text-dim print:text-black">
              {modules} modules, {lessons} lessons
            </p>
          )}
          <div className="mx-auto mt-10 grid max-w-md grid-cols-2 gap-6 border-t border-line pt-6 text-[13px] print:border-black">
            <div>
              <div className="label print:text-black">Exam score</div>
              <div className="mt-1 font-mono text-lg">{cert.score}%</div>
            </div>
            <div>
              <div className="label print:text-black">Awarded</div>
              <div className="mt-1 text-lg">{date}</div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
