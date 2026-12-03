import { HTML_SANDBOX } from "../runners/htmlHarness";
import type { ReactNode } from "react";

export type OutputTab = "console" | "preview" | "map";

const meta: Record<OutputTab, { label: string; icon: ReactNode }> = {
  console: { label: "Output", icon: null },
  preview: { label: "Preview", icon: null },
  map: { label: "All lessons", icon: null },
};

export function OutputTabs({
  tabs,
  active,
  onChange,
  children,
}: {
  tabs: OutputTab[];
  active: OutputTab;
  onChange: (tab: OutputTab) => void;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-ink">
      <div role="tablist" className="flex h-9 shrink-0 items-stretch border-b border-line">
        {tabs.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={active === tab}
            onClick={() => onChange(tab)}
            className={`flex items-center gap-2 px-4 text-[13px] transition-colors ${
              active === tab ? "text-snow shadow-[inset_0_-2px_0_var(--color-crimson)]" : "text-mute hover:text-snow"
            }`}
          >
            {meta[tab].icon}
            {meta[tab].label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}

export function PreviewFrame({ html }: { html: string | null }) {
  if (html === null) return <p className="p-3 text-[13px] text-dim">Run your code to see the page.</p>;
  return <iframe title="Preview" sandbox={HTML_SANDBOX} srcDoc={html} className="h-full w-full bg-white" />;
}
