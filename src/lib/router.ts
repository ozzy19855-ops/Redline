export const SANDBOX_LANGS = ["python", "javascript", "typescript", "sql", "html", "luau", "cpp", "rust", "scratch"] as const;
export type SandboxLang = (typeof SANDBOX_LANGS)[number];

import { useSyncExternalStore } from "react";

export type Route =
  | { name: "hub" }
  | { name: "sandbox"; lang: SandboxLang }
  | { name: "review" }
  | { name: "exam"; courseId: string }
  | { name: "certificate"; courseId: string }
  | { name: "lesson"; courseId: string; lessonId: string | null };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "sandbox") {
    const lang = (SANDBOX_LANGS as readonly string[]).includes(parts[1] ?? "") ? (parts[1] as SandboxLang) : "python";
    return { name: "sandbox", lang };
  }
  if (parts[0] === "review") return { name: "review" };
  if (parts[0] === "exam" && parts[1]) return { name: "exam", courseId: parts[1] };
  if (parts[0] === "certificate" && parts[1]) return { name: "certificate", courseId: parts[1] };
  if (parts[0] === "learn" && parts[1]) return { name: "lesson", courseId: parts[1], lessonId: parts[2] ?? null };
  return { name: "hub" };
}

const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};

let cachedHash = "";
let cachedRoute: Route = { name: "hub" };

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, () => {
    if (location.hash !== cachedHash) {
      cachedHash = location.hash;
      cachedRoute = parse(cachedHash);
    }
    return cachedRoute;
  });
}

export const href = {
  hub: () => "#/",
  sandbox: (lang: SandboxLang = "python") => (lang === "python" ? "#/sandbox" : `#/sandbox/${lang}`),
  review: () => "#/review",
  exam: (courseId: string) => `#/exam/${encodeURIComponent(courseId)}`,
  certificate: (courseId: string) => `#/certificate/${encodeURIComponent(courseId)}`,
  lesson: (courseId: string, lessonId?: string) =>
    `#/learn/${encodeURIComponent(courseId)}${lessonId ? `/${encodeURIComponent(lessonId)}` : ""}`,
};

export const navigate = (to: string) => {
  location.hash = to;
};
