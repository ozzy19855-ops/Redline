import type { ForbiddenPattern, LessonValidation, StdoutRegex } from "../courses";
import type { TestResult } from "../runners";

type CommentStyle = "hash" | "c" | "html" | "lua" | "sql";

const commentStyles: Record<string, CommentStyle> = {
  python: "hash",
  ruby: "hash",
  javascript: "c",
  typescript: "c",
  rust: "c",
  cpp: "c",
  luau: "lua",
  html: "html",
  sql: "sql",
};

/** Blanks out comments while keeping string literals intact, so patterns only see real code. */
export function stripComments(source: string, language: string): string {
  const style = commentStyles[language] ?? "hash";
  if (style === "html") return source.replace(/<!--[\s\S]*?-->/g, "");
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      out += ch;
      if (ch === "\\" && style !== "sql") {
        out += source[++i] ?? "";
      } else if (source.startsWith(quote, i)) {
        out += quote.slice(1);
        i += quote.length - 1;
        quote = null;
      }
      continue;
    }
    if (style === "hash" && ch === "#") {
      while (i < source.length && source[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (style === "lua" && source.startsWith("--", i)) {
      const block = /^--\[(=*)\[/.exec(source.slice(i, i + 20));
      if (block) {
        const end = source.indexOf(`]${block[1]}]`, i);
        i = end === -1 ? source.length : end + block[1].length + 1;
      } else {
        while (i < source.length && source[i] !== "\n") i++;
        out += "\n";
      }
      continue;
    }
    if (style === "sql" && source.startsWith("--", i)) {
      while (i < source.length && source[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if ((style === "c" || style === "sql") && source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 1;
      continue;
    }
    if (style === "c" && source.startsWith("//", i)) {
      while (i < source.length && source[i] !== "\n") i++;
      out += "\n";
      continue;
    }
    if (style === "c" && source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 1;
      continue;
    }
    const digitSeparator = language === "cpp" && ch === "'" && /[0-9a-fA-F]/.test(source[i - 1] ?? "");
    // In Rust a lone ' starts a lifetime ('a), not a quote; only 'x' and '\n' style char literals are quoted.
    if (language === "rust" && ch === "'" && !/^'(\\[^']{1,10}|[^\\'\n])'/.test(source.slice(i, i + 14))) {
      out += ch;
      continue;
    }
    if (!digitSeparator && (ch === '"' || ch === "'" || ((style === "c" || style === "lua") && ch === "`"))) {
      quote = style === "hash" && source.startsWith(ch.repeat(3), i) ? ch.repeat(3) : ch;
      out += quote;
      i += quote.length - 1;
      continue;
    }
    out += ch;
  }
  return out;
}

const normalise = (text: string) =>
  text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n")
    .trim();

export function checkForbidden(code: string, language: string, patterns: LessonValidation["forbiddenPatterns"]) {
  if (!patterns?.length) return [];
  const cleaned = stripComments(code, language);
  return patterns
    .map((p): ForbiddenPattern => (typeof p === "string" ? { pattern: p } : p))
    .filter((p) => new RegExp(p.pattern, p.flags ?? "m").test(cleaned))
    .map(
      (p): TestResult => ({
        name: "No shortcuts",
        passed: false,
        message: p.message ?? "Your solution uses a shortcut this exercise doesn't allow. Solve it the way the task describes.",
      }),
    );
}

/** Forgiving comparison: ignores capitals, commas, full stops, exclamation marks and extra spaces. */
export const loose = (text: string) =>
  normalise(text)
    .split("\n")
    .map((l) => l.replace(/[,.!]/g, "").toLowerCase().split(/\s+/).filter(Boolean).join(" "))
    .join("\n")
    .trim();

export function checkStdout(
  stdout: string,
  expected: string | StdoutRegex | undefined,
  strict = false,
): TestResult | null {
  if (expected === undefined) return null;
  if (typeof expected === "string") {
    const exact = normalise(stdout) === normalise(expected);
    const passed = exact || (!strict && loose(stdout) === loose(expected));
    return {
      name: "Output matches",
      passed,
      message: passed ? "" : `Expected output:\n${normalise(expected)}\n\nYour output:\n${normalise(stdout) || "(nothing)"}`,
      note: passed && !exact ? `Passed! (Example used: ${normalise(expected)})` : undefined,
    };
  }
  const passed = new RegExp(expected.regex, expected.flags ?? (strict ? "m" : "mi")).test(stdout);
  return { name: "Output matches", passed, message: passed ? "" : "Your output doesn't match what the task asks for yet." };
}
