#!/usr/bin/env node
// Runs every lesson's reference solution through the real grader (Pyodide in Node)
// and confirms that it passes while the starter code does not. Review questions
// that predict output are executed to prove their marked answer is right, and
// every final-exam question is checked the same way.

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPyodide } from "pyodide";
import { checkForbidden, checkStdout } from "../src/grading/checks.ts";
import { gradeProject } from "../src/blocks/runtime.ts";
import { runSandbox } from "../src/workers/jsSandbox.ts";
import { runLuau } from "../src/workers/luauSandbox.ts";
import { runCppNode } from "./cpp-node.mjs";
import { runRustNode } from "./rust-node.mjs";
import ts from "typescript";
import { TS_LIB } from "../src/vendor/tsLib.ts";
import { runTypeScript, TypeScriptChecker } from "../src/workers/tsCore.ts";

const tsChecker = new TypeScriptChecker(ts, TS_LIB);
import initSqlJs from "sql.js";
import { runSql } from "../src/workers/sqlCore.ts";
const SQL = await initSqlJs();
import { buildGradingDocument } from "../src/runners/htmlHarness.ts";

// HTML & CSS lessons are graded in a real browser engine.
let browser = null;
let noBrowser = false;
async function htmlPage() {
  if (browser) return browser;
  if (noBrowser) return null;
  const candidates = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].filter(Boolean);
  const executablePath = candidates.find((p) => existsSync(p));
  if (!executablePath) {
    noBrowser = true;
    return null;
  }
  const { chromium } = await import("playwright-core");
  browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
  return browser;
}

async function gradeHtml(lesson, code) {
  const page = await (await htmlPage()).newPage({ viewport: { width: 1024, height: 768 } });
  const v = lesson.validation;
  let result;
  try {
    await page.exposeFunction("__redlineResize", (width, height) => page.setViewportSize({ width, height }));
    await page.setContent(buildGradingDocument(code, v.testCode ?? "", "verify"));
    await page.waitForFunction(() => window.__redlineResult, null, { timeout: 5000 });
    result = await page.evaluate(() => window.__redlineResult);
  } catch (err) {
    return { passed: false, error: { traceback: String(err.message).split("\n")[0] }, failures: [] };
  } finally {
    await page.close();
  }
  if (result.error) return { passed: false, error: { traceback: result.error }, failures: [] };
  const checks = [...checkForbidden(code, "html", v.forbiddenPatterns), ...result.tests];
  const stdoutCheck = checkStdout(result.logs, v.expectedStdout, v.strictOutput);
  if (stdoutCheck) checks.push(stdoutCheck);
  return { passed: checks.length > 0 && checks.every((c) => c.passed), error: null, failures: checks.filter((c) => !c.passed) };
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const coursesDir = join(root, "public", "courses");
const harness = readFileSync(join(root, "src", "workers", "harness.py"), "utf8");

const py = await loadPyodide({ indexURL: join(root, "node_modules", "pyodide") + "/" });
let stdin = [];
let printed = "";
py.setStdout({ batched: (s) => (printed += s + "\n") });
py.setStderr({ batched: (s) => (printed += s + "\n") });
py.FS.writeFile("/home/pyodide/redline_harness.py", harness);
py.runPython("import sys; sys.path.insert(0, '/home/pyodide'); import redline_harness");
const grader = py.pyimport("redline_harness");
grader.install_stdin(() => (stdin.length ? stdin.shift() : null));

function grade(lesson, language, code) {
  stdin = [...(lesson.validation.stdin ?? [])];
  printed = "";
  const proxy = grader.grade(code, lesson.validation.testCode ?? "", Boolean(lesson.validation.strictOutput));
  const result = proxy.toJs({ dict_converter: Object.fromEntries });
  proxy.destroy();
  const checks = [
    ...checkForbidden(code, language, lesson.validation.forbiddenPatterns),
    ...result.tests,
  ];
  const stdoutCheck = checkStdout(result.stdout, lesson.validation.expectedStdout, lesson.validation.strictOutput);
  if (stdoutCheck) checks.push(stdoutCheck);
  const passed = !result.error && checks.length > 0 && checks.every((c) => c.passed);
  return { passed, error: result.error, failures: checks.filter((c) => !c.passed) };
}

// Text languages: JavaScript and Luau run in-process, C++ via clang compiled to WebAssembly, Rust via a local rustc.
// C++ and Rust review snippets without a main are wrapped in one before running.
const wrapCpp = (req) => (req.mode === "run" && !/\bmain\s*\(/.test(req.code) ? { ...req, code: `int main() {\n${req.code}\n}\n` } : req);
const wrapRust = (req) => (req.mode === "run" && !/\bfn\s+main\s*\(/.test(req.code) ? { ...req, code: `fn main() {\n${req.code}\n}\n` } : req);
const RUNTIMES = {
  "js-sandbox": { run: runSandbox, language: "javascript" },
  luau: { run: runLuau, language: "luau" },
  cpp: { run: (req) => runCppNode(wrapCpp(req)), language: "cpp" },
  rust: { run: (req) => runRustNode(wrapRust(req)), language: "rust" },
  sql: { run: (req) => Promise.resolve(runSql(SQL, req)), language: "sql" },
  typescript: { run: (req) => runTypeScript(tsChecker, req), language: "typescript" },
};

async function gradeJs(lesson, code, runnerType = "js-sandbox") {
  const { run, language } = RUNTIMES[runnerType];
  const v = lesson.validation;
  const result = await run({ code, mode: "grade", testCode: v.testCode ?? "", setup: v.setup, strict: v.strictOutput, stdinLines: v.stdin ?? [] });
  const checks = [...checkForbidden(code, language, v.forbiddenPatterns), ...result.tests];
  const stdoutCheck = checkStdout(result.stdout, v.expectedStdout, v.strictOutput);
  if (stdoutCheck) checks.push(stdoutCheck);
  const passed = !result.error && checks.length > 0 && checks.every((c) => c.passed);
  return { passed, error: result.error, failures: checks.filter((c) => !c.passed) };
}

async function checkJsReviews(lesson, runnerType = "js-sandbox") {
  const problems = [];
  for (const q of lesson.review ?? []) {
    if (!Array.isArray(q.options) || q.answer < 0 || q.answer >= q.options.length) {
      problems.push(`${q.id}: answer index out of range`);
      continue;
    }
    if (new Set(q.options).size !== q.options.length) problems.push(`${q.id}: duplicate options`);
    if (!q.checkOutput) continue;
    const r = await RUNTIMES[runnerType].run({ code: q.code, mode: "run" });
    if (r.error) {
      problems.push(`${q.id}: code raised ${r.error.traceback}`);
      continue;
    }
    const actual = r.stdout.replace(/\n$/, "");
    if (actual !== q.options[q.answer]) problems.push(`${q.id}: prints ${JSON.stringify(actual)}, answer is ${JSON.stringify(q.options[q.answer])}`);
  }
  return problems;
}

py.runPython(`
import io as _io, contextlib as _ctx
def _capture(src):
    buf = _io.StringIO()
    with _ctx.redirect_stdout(buf):
        exec(compile(src, "review.py", "exec"), {"__name__": "__main__"})
    return buf.getvalue()
`);
const capture = py.globals.get("_capture");

function checkReviews(lesson) {
  const problems = [];
  for (const q of lesson.review ?? []) {
    if (!Array.isArray(q.options) || q.answer < 0 || q.answer >= q.options.length) {
      problems.push(`${q.id}: answer index out of range`);
      continue;
    }
    if (new Set(q.options).size !== q.options.length) problems.push(`${q.id}: duplicate options`);
    if (!q.checkOutput) continue;
    grader._fresh_workdir();
    let actual;
    try {
      actual = capture(q.code).replace(/\n$/, "");
    } catch (err) {
      problems.push(`${q.id}: code raised ${err.message.split("\n").at(-2)}`);
      continue;
    }
    if (actual !== q.options[q.answer]) problems.push(`${q.id}: prints ${JSON.stringify(actual)}, answer is ${JSON.stringify(q.options[q.answer])}`);
  }
  return problems;
}

const only = process.argv[2];
const courseDirs = readdirSync(coursesDir).filter((c) => !only || c === only);
let failures = 0;
for (const course of courseDirs) {
  const manifestPath = join(coursesDir, course, "manifest.json");
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (manifest.runnerType === "blocks") {
    for (const mod of manifest.modules) {
      for (const id of mod.lessons) {
        const lesson = JSON.parse(readFileSync(join(coursesDir, course, "lessons", `${id}.json`), "utf8"));
        const opts = { answers: lesson.validation.stdin };
        const passes = (code) => gradeProject(code, lesson.validation.testCode ?? "", opts).results;
        const solution = passes(lesson.solutionCode);
        const starter = passes(lesson.starterCode);
        const solved = solution.length > 0 && solution.every((r) => r.passed);
        const starterSolved = starter.length > 0 && starter.every((r) => r.passed);
        const ok = solved && !starterSolved;
        if (!ok) failures++;
        console.log(`${ok ? "ok  " : "FAIL"} ${course}/${id}`);
        for (const r of solution.filter((r) => !r.passed)) console.log(`     solution failed: ${r.name} — ${r.message}`);
        if (starterSolved) console.log("     starter project already passes");
      }
    }
    continue;
  }
  if (manifest.runnerType in RUNTIMES) {
    const rt = manifest.runnerType;
    const ids = new Set();
    for (const mod of manifest.modules) {
      for (const id of mod.lessons) {
        if (ids.has(id)) console.log(`FAIL ${course}/${id}: duplicate lesson id`), failures++;
        ids.add(id);
        const lesson = JSON.parse(readFileSync(join(coursesDir, course, "lessons", `${id}.json`), "utf8"));
        const solution = await gradeJs(lesson, lesson.solutionCode, rt);
        const starter = await gradeJs(lesson, lesson.starterCode, rt);
        const reviewProblems = await checkJsReviews(lesson, rt);
        const ok = solution.passed && !starter.passed && reviewProblems.length === 0;
        if (!ok) failures++;
        console.log(`${ok ? "ok  " : "FAIL"} ${course}/${id}`);
        if (!solution.passed) console.log("     solution failed:", JSON.stringify(solution.error ?? solution.failures, null, 2));
        if (starter.passed) console.log("     starter code already passes");
        for (const p of reviewProblems) console.log(`     review ${p}`);
      }
    }
    continue;
  }
  if (manifest.runnerType === "html-preview") {
    if (!(await htmlPage())) {
      console.log(`skip ${course}: no Chrome/Chromium found (set CHROME_PATH to grade HTML lessons)`);
      continue;
    }
    for (const mod of manifest.modules) {
      for (const id of mod.lessons) {
        const lesson = JSON.parse(readFileSync(join(coursesDir, course, "lessons", `${id}.json`), "utf8"));
        const solution = await gradeHtml(lesson, lesson.solutionCode);
        const starter = await gradeHtml(lesson, lesson.starterCode);
        const ok = solution.passed && !starter.passed;
        if (!ok) failures++;
        console.log(`${ok ? "ok  " : "FAIL"} ${course}/${id}`);
        if (!solution.passed) console.log("     solution failed:", JSON.stringify(solution.error ?? solution.failures, null, 2));
        if (starter.passed) console.log("     starter code already passes");
      }
    }
    continue;
  }
  if (manifest.runnerType !== "pyodide") continue;

  for (const mod of manifest.modules) {
    for (const id of mod.lessons) {
      const lesson = JSON.parse(readFileSync(join(coursesDir, course, "lessons", `${id}.json`), "utf8"));
      const solution = grade(lesson, manifest.language, lesson.solutionCode);
      const starter = grade(lesson, manifest.language, lesson.starterCode);
      const reviewProblems = checkReviews(lesson);
      const ok = solution.passed && !starter.passed && reviewProblems.length === 0;
      if (!ok) failures++;
      console.log(`${ok ? "ok  " : "FAIL"} ${course}/${id}`);
      if (!solution.passed) {
        console.log("     solution failed:", JSON.stringify(solution.error ?? solution.failures, null, 2));
      }
      if (starter.passed) console.log("     starter code already passes");
      for (const p of reviewProblems) console.log(`     review ${p}`);
    }
  }
}

// Exam banks: every question must be solvable, and its starter must not already pass.
for (const course of courseDirs) {
  const examPath = join(coursesDir, course, "exam.json");
  if (!existsSync(examPath)) continue;
  const manifest = JSON.parse(readFileSync(join(coursesDir, course, "manifest.json"), "utf8"));
  const exam = JSON.parse(readFileSync(examPath, "utf8"));
  if (exam.pool.length < exam.questionsPerAttempt * 2) {
    failures++;
    console.log(`FAIL ${course}/exam: pool too small for two different attempts`);
  }
  for (const question of exam.pool) {
    let solved;
    let starterSolved;
    if (manifest.runnerType === "blocks") {
      const opts = { answers: question.validation.stdin };
      const ok = (code) => {
        const r = gradeProject(code, question.validation.testCode ?? "", opts).results;
        return r.length > 0 && r.every((x) => x.passed);
      };
      solved = ok(question.solutionCode);
      starterSolved = ok(question.starterCode);
    } else if (manifest.runnerType === "html-preview") {
      if (!(await htmlPage())) continue;
      const sol = await gradeHtml(question, question.solutionCode);
      solved = sol.passed;
      if (!solved) console.log("     solution failed:", JSON.stringify(sol.error ?? sol.failures));
      starterSolved = (await gradeHtml(question, question.starterCode)).passed;
    } else if (manifest.runnerType in RUNTIMES) {
      const sol = await gradeJs(question, question.solutionCode, manifest.runnerType);
      solved = sol.passed;
      if (!solved) console.log("     solution failed:", JSON.stringify(sol.error ?? sol.failures));
      starterSolved = (await gradeJs(question, question.starterCode, manifest.runnerType)).passed;
    } else {
      const sol = grade(question, manifest.language, question.solutionCode);
      solved = sol.passed;
      if (!solved) console.log("     solution failed:", JSON.stringify(sol.error ?? sol.failures));
      starterSolved = grade(question, manifest.language, question.starterCode).passed;
    }
    const ok = solved && !starterSolved;
    if (!ok) failures++;
    console.log(`${ok ? "ok  " : "FAIL"} ${course}/exam/${question.id}${starterSolved ? " (starter already passes)" : ""}`);
  }
}

await browser?.close();

if (failures) {
  console.error(`\n${failures} lesson(s) failed verification`);
  process.exit(1);
}
console.log("\nall lessons verified");
