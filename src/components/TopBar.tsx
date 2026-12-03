import { useRef, useState, type ReactNode } from "react";
import { liveStreak, progress, todayXp, useProgress } from "../state/progress";
import { desktop, downloadFile, isTauri } from "../lib/platform";
import { href } from "../lib/router";
import { setTheme, useTheme } from "../lib/theme";
import { DownloadIcon, Logo, UploadIcon } from "./Icons";

export function useToast() {
  const [toast, setToast] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = (text: string, tone: "ok" | "err" = "ok") => {
    window.clearTimeout(timer.current);
    setToast({ text, tone });
    timer.current = window.setTimeout(() => setToast(null), 4000);
  };
  const node = toast && (
    <div
      role="status"
      className={`rise fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-[3px] px-4 py-2 text-[13px] ${
        toast.tone === "ok" ? "bg-snow text-ink" : "bg-crimson text-white"
      }`}
    >
      {toast.text}
    </div>
  );
  return { show, node };
}

export function ProgressTransfer({ compact = false }: { compact?: boolean }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const toast = useToast();

  const exportProgress = async () => {
    const json = JSON.stringify(progress.exportFile(), null, 2);
    const name = `redline-progress-${new Date().toISOString().slice(0, 10)}.json`;
    if (isTauri) {
      try {
        const path = await desktop.exportProgress(json, name);
        toast.show(`Saved to ${path}`);
        return;
      } catch {
        /* fall back to a browser download */
      }
    }
    downloadFile(json, name);
    toast.show("Progress saved to your downloads");
  };

  const importProgress = async (file: File) => {
    try {
      const { lessons } = progress.importFile(await file.text());
      toast.show(`Imported. ${lessons} lessons done in total.`);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Import failed", "err");
    }
  };

  return (
    <>
      <button className={`btn ${compact ? "btn-ghost" : ""}`} onClick={exportProgress} title="Export progress to a JSON file">
        <DownloadIcon size={14} />
        Export
      </button>
      <button className={`btn ${compact ? "btn-ghost" : ""}`} onClick={() => fileInput.current?.click()} title="Import a progress file">
        <UploadIcon size={14} />
        Import
      </button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importProgress(file);
          e.target.value = "";
        }}
      />
      {toast.node}
    </>
  );
}

function NavLink({ to, active, children }: { to: string; active: boolean; children: ReactNode }) {
  return (
    <a
      href={to}
      aria-current={active ? "page" : undefined}
      className={`flex h-12 items-center border-b-2 px-1 text-[14px] transition-colors ${
        active ? "border-crimson text-snow" : "border-transparent text-mute hover:text-snow"
      }`}
    >
      {children}
    </a>
  );
}

export function TopBar({ active, children }: { active: "hub" | "sandbox" | "lesson" | "review"; children?: ReactNode }) {
  const streak = useProgress(liveStreak);
  const today = useProgress(todayXp);
  const goal = useProgress((p) => p.settings.dailyGoal);
  const theme = useTheme();

  return (
    <header className="flex h-12 shrink-0 items-center gap-6 border-b border-line bg-ink px-4">
      <a href={href.hub()} className="flex items-center gap-1.5" aria-label="Redline home">
        <Logo size={20} />
        <span className="text-[15px] font-semibold tracking-[-0.01em]">Redline</span>
      </a>
      <nav className="flex items-center gap-5">
        <NavLink to={href.hub()} active={active === "hub"}>
          Courses
        </NavLink>
        <NavLink to={href.review()} active={active === "review"}>
          Review
        </NavLink>
        <NavLink to={href.sandbox()} active={active === "sandbox"}>
          Sandbox
        </NavLink>
      </nav>
      <div className="min-w-0 flex-1">{children}</div>
      <div className="num flex items-center gap-5 text-[13px] text-mute">
        <span title="Today's XP">
          <span className={today >= goal ? "text-crimson" : "text-snow"}>{Math.min(today, goal)}</span>/{goal} XP today
        </span>
        <span title="Days in a row you've hit your goal">
          <span className="text-snow">{streak}</span> day streak
        </span>
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          className="hover:text-snow"
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? "Light" : "Dark"}
        </button>
      </div>
    </header>
  );
}
