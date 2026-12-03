// Builds the documents the HTML & CSS course runs in. Learner pages run in a sandboxed
// frame with its own (opaque) origin; small injected scripts forward console output and,
// when grading, run the lesson's checks inside the page and post the results back.

export interface HtmlGradeMessage {
  source: "redline-grade";
  token: string;
  tests: { name: string; passed: boolean; message: string }[];
  logs: string;
  error: string | null;
}

export interface HtmlLogMessage {
  source: "redline-log";
  token: string;
  stream: "stdout" | "stderr";
  text: string;
}

/** A JS string literal that is safe to embed inside an inline <script>. */
const literal = (s: string) => JSON.stringify(s).replace(/<\//g, "<\\/").replace(/<!--/g, "<\\!--");

/** Runs before any learner script: captures console output and uncaught errors. */
const consoleHook = (token: string) => `<script>(() => {
  const token = ${JSON.stringify(token)};
  const logs = (window.__redlineLogs = []);
  const fmt = (v) => {
    if (typeof v === "string") return v;
    if (v instanceof Element) return "<" + v.tagName.toLowerCase() + (v.id ? "#" + v.id : "") + (v.classList.length ? "." + [...v.classList].join(".") : "") + ">";
    if (v instanceof Error) return v.name + ": " + v.message;
    try { return typeof v === "object" && v !== null ? JSON.stringify(v) : String(v); } catch { return String(v); }
  };
  const send = (stream, args) => {
    const text = args.map(fmt).join(" ") + "\\n";
    if (stream === "stdout") logs.push(text);
    try { parent.postMessage({ source: "redline-log", token, stream, text }, "*"); } catch {}
  };
  for (const k of ["log", "info", "debug"]) console[k] = (...a) => send("stdout", a);
  for (const k of ["warn", "error"]) console[k] = (...a) => send("stderr", a);
  window.addEventListener("error", (e) => send("stderr", [(e.error && e.error.name ? e.error.name + ": " + e.error.message : e.message) + (e.lineno ? " (line " + e.lineno + ")" : "")]));
  window.addEventListener("unhandledrejection", (e) => send("stderr", ["Uncaught (in promise) " + fmt(e.reason)]));
  for (const k of ["alert", "confirm", "prompt"]) window[k] = (m) => { send("stdout", ["[" + k + "] " + (m ?? "")]); return k === "confirm" ? true : null; };
})();</script>`;

/** Runs after the page has loaded: executes the checks and reports back. */
const gradeScript = (token: string, testCode: string, source: string) => `<script>(() => {
  const token = ${JSON.stringify(token)};
  const source = ${literal(source)};
  const testCode = ${literal(testCode)};
  const finish = (payload) => {
    const msg = { source: "redline-grade", token, logs: (window.__redlineLogs || []).join(""), ...payload };
    window.__redlineResult = msg;
    try { parent.postMessage(msg, "*"); } catch {}
  };
  const run = async () => {
    const tests = [];
    const fail = (m) => { const e = new Error(m); e.redline = true; throw e; };
    const loose = (s) => String(s).toLowerCase().replace(/[\\s,.!]+/g, "");
    const pick = (t) => (typeof t === "string" ? document.querySelector(t) : t);
    let pendingResize = null;
    const resizeTo = async (width, height) => {
      if (typeof window.__redlineResize === "function") await window.__redlineResize(width, height);
      else await new Promise((resolve) => {
        const onReply = (e) => { if (e.data && e.data.source === "redline-resized" && e.data.token === token) { window.removeEventListener("message", onReply); resolve(); } };
        window.addEventListener("message", onReply);
        parent.postMessage({ source: "redline-resize", token, width, height }, "*");
      });
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    };
    const h = {
      test: (name, fn) => tests.push({ name, fn }),
      assert: (c, m = "Not quite right yet.") => { if (!c) fail(m); },
      eq: (a, b, label) => { const A = JSON.stringify(a), B = JSON.stringify(b); if (A !== B) fail((label ? label + ": e" : "E") + "xpected " + B + " but got " + A + "."); },
      same: (a, b) => loose(a) === loose(b),
      $: (s) => document.querySelector(s),
      $$: (s) => [...document.querySelectorAll(s)],
      has: (s) => document.querySelector(s) !== null,
      text: (t) => { const el = pick(t); return el ? el.textContent.replace(/\\s+/g, " ").trim() : null; },
      attr: (t, name) => { const el = pick(t); return el ? el.getAttribute(name) : null; },
      css: (t, prop, pseudo) => { const el = pick(t); if (!el) fail("Couldn't find " + t + "."); return getComputedStyle(el, pseudo || null).getPropertyValue(prop).trim(); },
      px: (t, prop) => parseFloat(h.css(t, prop)),
      rect: (t) => { const el = pick(t); if (!el) fail("Couldn't find " + t + "."); return el.getBoundingClientRect(); },
      rgb: (color) => { const d = document.createElement("div"); d.style.color = color; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; },
      click: (t) => { const el = pick(t); if (!el) fail("Couldn't find " + t + " to click."); el.click(); },
      type: (t, value) => { const el = pick(t); if (!el) fail("Couldn't find " + t + " to type into."); el.focus(); el.value = value; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); },
      key: (t, key, opts = {}) => { const el = pick(t) || document.body; for (const type of ["keydown", "keyup"]) el.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, ...opts })); },
      submit: (t) => { const f = pick(t); if (!f) fail("Couldn't find the form " + t + "."); if (f.requestSubmit) f.requestSubmit(); else f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); },
      wait: (ms = 0) => new Promise((r) => setTimeout(r, ms)),
      logs: () => (window.__redlineLogs || []).join(""),
      rules: (selectorText) => { const out = []; const walk = (list, media) => { for (const r of list) { if (r.cssRules && r.media) walk(r.cssRules, r.media.mediaText); else if (r.cssRules && !r.selectorText) walk(r.cssRules, media); if (r.selectorText && (!selectorText || r.selectorText.split(",").map((s) => s.trim()).includes(selectorText))) out.push({ selector: r.selectorText, media, style: r.style }); } }; for (const sheet of document.styleSheets) { try { walk(sheet.cssRules, null); } catch {} } return out; },
      source,
      // Resizes the page's viewport (for media queries) and returns helpers for it.
      viewport: async (width, height = 800) => {
        if (pendingResize) await pendingResize;
        await resizeTo(width, height);
        return {
          doc: document, win: window, $: h.$, $$: h.$$, css: h.css, rect: h.rect,
          close: () => (pendingResize = resizeTo(1024, 768)),
        };
      },
    };
    try {
      await new Function(...Object.keys(h), '"use strict"; return (async () => {\\n' + testCode + '\\n})();')(...Object.values(h));
    } catch (err) {
      return finish({ tests: [], error: "The checks couldn't run: " + (err && err.message) });
    }
    const results = [];
    for (const t of tests) {
      if (pendingResize) { await pendingResize; pendingResize = null; }
      try { await t.fn(); results.push({ name: t.name, passed: true, message: "" }); }
      catch (err) { results.push({ name: t.name, passed: false, message: err && err.redline ? err.message : (err && err.name ? err.name + ": " + err.message : String(err)) }); }
    }
    finish({ tests: results, error: null });
  };
  if (document.readyState === "complete") setTimeout(run, 30);
  else window.addEventListener("load", () => setTimeout(run, 30));
})();</script>`;

function injectHead(html: string, snippet: string): string {
  const head = /<head\b[^>]*>/i.exec(html);
  if (head) return html.slice(0, head.index + head[0].length) + snippet + html.slice(head.index + head[0].length);
  const htmlTag = /<html\b[^>]*>/i.exec(html);
  if (htmlTag) return html.slice(0, htmlTag.index + htmlTag[0].length) + snippet + html.slice(htmlTag.index + htmlTag[0].length);
  const doctype = /<!doctype[^>]*>/i.exec(html);
  if (doctype) return html.slice(0, doctype.index + doctype[0].length) + snippet + html.slice(doctype.index + doctype[0].length);
  return snippet + html;
}

function injectEnd(html: string, snippet: string): string {
  const close = html.search(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i);
  return close === -1 ? html + snippet : html.slice(0, close) + snippet + html.slice(close);
}

export function buildPreviewDocument(code: string, token: string): string {
  return injectHead(code, consoleHook(token));
}

export function buildGradingDocument(code: string, testCode: string, token: string): string {
  return injectEnd(injectHead(code, consoleHook(token)), gradeScript(token, testCode, code));
}

/** Sandbox flags for learner pages: scripts and forms, but never the app's own origin. */
export const HTML_SANDBOX = "allow-scripts allow-forms";
