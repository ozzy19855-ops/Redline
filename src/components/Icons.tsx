import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function make(paths: ReactNode) {
  return function Icon({ size = 16, ...props }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        {...props}
      >
        {paths}
      </svg>
    );
  };
}

export const PlayIcon = make(<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />);
export const StopIcon = make(<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />);
export const CheckIcon = make(<path d="M5 12.5l4.5 4.5L19 7.5" />);
export const CrossIcon = make(<path d="M6 6l12 12M18 6L6 18" />);
export const ResetIcon = make(
  <>
    <path d="M4 12a8 8 0 1 0 2.4-5.7" />
    <path d="M4 4v4.5h4.5" />
  </>,
);
export const TextSizeIcon = make(
  <>
    <path d="M3 18l5-12 5 12M4.8 14h6.4" />
    <path d="M15 18l3-7.5 3 7.5M15.9 16h4.2" />
  </>,
);
export const TerminalIcon = make(
  <>
    <path d="M5 8l4 4-4 4" />
    <path d="M12 17h7" />
  </>,
);
export const MapIcon = make(
  <>
    <path d="M9 4L3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5z" />
    <path d="M9 4v13.5M15 6.5V20" />
  </>,
);
export const BulbIcon = make(
  <>
    <path d="M9 18h6M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" />
  </>,
);
export const FlameIcon = make(
  <path d="M12 21c-3.9 0-7-2.8-7-6.7 0-3.3 2.4-5.6 4-7.6.4 1.8 1.4 3 2.6 3.4C11.4 7 12.5 4.6 14.6 3c.3 3 4.4 5.3 4.4 11.3 0 3.9-3.1 6.7-7 6.7z" />,
);
export const BoltIcon = make(<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />);
export const ChevronLeft = make(<path d="M15 5l-7 7 7 7" />);
export const ChevronRight = make(<path d="M9 5l7 7-7 7" />);
export const ChevronDown = make(<path d="M5 9l7 7 7-7" />);
export const DownloadIcon = make(
  <>
    <path d="M12 4v11M7 10.5l5 5 5-5" />
    <path d="M4 19.5h16" />
  </>,
);
export const UploadIcon = make(
  <>
    <path d="M12 16V5M7 9.5l5-5 5 5" />
    <path d="M4 19.5h16" />
  </>,
);
export const GridIcon = make(
  <>
    <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
  </>,
);
export const CodeIcon = make(<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5" />);
export const LockIcon = make(
  <>
    <rect x="5" y="10.5" width="14" height="10" rx="1.5" />
    <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
  </>,
);
export const AwardIcon = make(
  <>
    <circle cx="12" cy="9" r="5.5" />
    <path d="M8.5 13.3L7 21l5-2.5 5 2.5-1.5-7.7" />
  </>,
);
export const ClockIcon = make(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>,
);
export const WindowIcon = make(
  <>
    <rect x="3.5" y="4.5" width="17" height="15" rx="1.5" />
    <path d="M3.5 9h17" />
  </>,
);
export const SnowflakeIcon = make(
  <>
    <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" />
    <path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" />
  </>,
);
export const CardsIcon = make(
  <>
    <rect x="7" y="3.5" width="13" height="15" rx="1.5" />
    <path d="M4 7v12a1.5 1.5 0 0 0 1.5 1.5H16" />
  </>,
);
export const BellIcon = make(
  <>
    <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </>,
);
export const PlusIcon = make(<path d="M12 5v14M5 12h14" />);

export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <path d="M4.5 6.5 10 12l-5.5 5.5" fill="none" stroke="var(--color-snow)" strokeWidth="2.4" strokeLinecap="square" />
      <path d="M12 18.5h8" stroke="var(--color-crimson)" strokeWidth="2.4" strokeLinecap="square" />
    </svg>
  );
}

const languageIcons: Record<string, ReactNode> = {
  python: (
    <>
      <path d="M5.5 17.5c0-2.8 2.4-3.7 6.5-3.7s6.5-1 6.5-3.8-2.6-3.7-6-3.7H9" />
      <path d="M12 20.5c3.2 0 6.5-.6 6.5-3" />
      <circle cx="7.4" cy="6.3" r="1.6" />
      <path d="M5.8 6.3H3.5" />
    </>
  ),
  scratch: (
    <path d="M4 8.5h3.2a2.3 2.3 0 1 1 4.6 0H15v3.3a2.3 2.3 0 1 1 0 4.6v3.1H11.8a2.3 2.3 0 1 0-4.6 0H4V16.4a2.3 2.3 0 1 0 0-4.6z" />
  ),
  javascript: (
    <>
      <path d="M8.5 4.5c-2 0-2.5 1-2.5 2.5v2.5c0 1.2-.8 2.5-2 2.5 1.2 0 2 1.3 2 2.5V17c0 1.5.5 2.5 2.5 2.5" />
      <path d="M15.5 4.5c2 0 2.5 1 2.5 2.5v2.5c0 1.2.8 2.5 2 2.5-1.2 0-2 1.3-2 2.5V17c0 1.5-.5 2.5-2.5 2.5" />
    </>
  ),
  typescript: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
      <path d="M7 11h5M9.5 11v6.5M17.5 11.5c-.4-.6-1-.9-1.8-.9-1 0-1.7.6-1.7 1.4 0 1.9 3.7 1.2 3.7 3.4 0 .9-.8 1.6-2 1.6-.9 0-1.6-.4-2-1" />
    </>
  ),
  sql: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.8" />
      <path d="M5 6v12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8" />
    </>
  ),
  html: <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14" />,
  rust: <path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.4-.6-.6-2.4z" />,
  cpp: (
    <>
      <path d="M11 7.2A5.5 5.5 0 1 0 11 16.8" />
      <path d="M14 12h4M16 10v4M19 12h3M20.5 10.5v3" />
    </>
  ),
  luau: (
    <>
      <path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z" />
      <path d="M4.5 7.7L12 12l7.5-4.3M12 12v8.5" />
    </>
  ),
};

export function CourseGlyph({ icon, size = 22 }: { icon: string; accent?: string; size?: number }) {
  const glyph = languageIcons[icon];
  if (!glyph) return <span className="font-mono text-[12px] font-semibold">{icon.slice(0, 2).toUpperCase()}</span>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      {glyph}
    </svg>
  );
}
