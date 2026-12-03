import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

interface Props {
  direction: "row" | "column";
  initial: number;
  min?: number;
  storageKey?: string;
  children: [ReactNode, ReactNode];
  className?: string;
}

function readStored(key: string | undefined, fallback: number) {
  if (!key) return fallback;
  try {
    const v = Number(localStorage.getItem(`split:${key}`));
    return v > 0.05 && v < 0.95 ? v : fallback;
  } catch {
    return fallback;
  }
}

export function SplitPane({ direction, initial, min = 160, storageKey, children, className = "" }: Props) {
  const [ratio, setRatio] = useState(() => readStored(storageKey, initial));
  const host = useRef<HTMLDivElement>(null);
  const row = direction === "row";

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      const el = host.current;
      if (!el) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const total = row ? rect.width : rect.height;
      let latest = ratio;
      const move = (ev: PointerEvent) => {
        const offset = row ? ev.clientX - rect.left : ev.clientY - rect.top;
        const clamped = Math.min(total - min, Math.max(min, offset));
        latest = clamped / total;
        setRatio(latest);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        document.body.style.cursor = "";
        if (storageKey) {
          try {
            localStorage.setItem(`split:${storageKey}`, String(latest));
          } catch {
            /* storage unavailable */
          }
        }
      };
      document.body.style.cursor = row ? "col-resize" : "row-resize";
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    [min, ratio, row, storageKey],
  );

  return (
    <div ref={host} className={`flex min-h-0 min-w-0 ${row ? "flex-row" : "flex-col"} ${className}`}>
      <div className="min-h-0 min-w-0 overflow-hidden" style={{ flexBasis: `${ratio * 100}%`, flexShrink: 0 }}>
        {children[0]}
      </div>
      <div
        role="separator"
        aria-orientation={row ? "vertical" : "horizontal"}
        onPointerDown={onPointerDown}
        className={`group relative shrink-0 bg-line ${row ? "w-px cursor-col-resize" : "h-px cursor-row-resize"}`}
      >
        <div className={`absolute z-10 transition-colors group-hover:bg-crimson/60 ${row ? "-inset-x-1 inset-y-0" : "-inset-y-1 inset-x-0"}`} />
      </div>
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden">{children[1]}</div>
    </div>
  );
}
