import { Marked, type Tokens } from "marked";
import { highlightCode, classHighlighter } from "@lezer/highlight";
import type { Parser } from "@lezer/common";
import { pythonLanguage } from "@codemirror/lang-python";
import { javascriptLanguage, typescriptLanguage } from "@codemirror/lang-javascript";
import { SQLite } from "@codemirror/lang-sql";
import { htmlLanguage } from "@codemirror/lang-html";
import { cssLanguage } from "@codemirror/lang-css";
import { StreamLanguage } from "@codemirror/language";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { cppLanguage } from "@codemirror/lang-cpp";
import { rustLanguage } from "@codemirror/lang-rust";

const luaParser = StreamLanguage.define(lua).parser;

const parsers: Record<string, Parser> = {
  python: pythonLanguage.parser,
  py: pythonLanguage.parser,
  javascript: javascriptLanguage.parser,
  js: javascriptLanguage.parser,
  typescript: typescriptLanguage.parser,
  ts: typescriptLanguage.parser,
  sql: SQLite.language.parser,
  html: htmlLanguage.parser,
  css: cssLanguage.parser,
  lua: luaParser,
  luau: luaParser,
  cpp: cppLanguage.parser,
  "c++": cppLanguage.parser,
  rust: rustLanguage.parser,
  rs: rustLanguage.parser,
};

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function highlight(code: string, lang: string) {
  const parser = parsers[lang];
  if (!parser) return escapeHtml(code);
  let html = "";
  highlightCode(
    code,
    parser.parse(code),
    classHighlighter,
    (text, classes) => {
      html += classes ? `<span class="${classes}">${escapeHtml(text)}</span>` : escapeHtml(text);
    },
    () => (html += "\n"),
  );
  return html;
}

const marked = new Marked({
  gfm: true,
  renderer: {
    code({ text, lang }: Tokens.Code) {
      const language = (lang ?? "").trim().split(/\s+/)[0] || "text";
      return `<pre class="code-block" data-lang="${escapeHtml(language)}"><code>${highlight(text, language)}</code></pre>`;
    },
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return escapeHtml(text);
    },
    link({ href, text }: Tokens.Link) {
      return `<span class="md-link" title="${escapeHtml(href)}">${escapeHtml(text)}</span>`;
    },
  },
});

const cache = new Map<string, string>();

export function renderMarkdown(source: string) {
  let html = cache.get(source);
  if (!html) {
    html = marked.parse(source, { async: false }) as string;
    cache.set(source, html);
  }
  return html;
}
