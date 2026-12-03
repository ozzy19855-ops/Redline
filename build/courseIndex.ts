import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

const RUNNERS = new Set(["pyodide", "js-sandbox", "html-preview", "luau", "cpp", "rust", "typescript", "sql", "blocks"]);
const LESSON_FIELDS = [
  "id",
  "moduleId",
  "order",
  "title",
  "xpReward",
  "estimatedMinutes",
  "theoryMarkdown",
  "taskDescription",
  "starterCode",
  "hints",
  "solutionCode",
  "validation",
] as const;

interface ManifestModule {
  id: string;
  title: string;
  lessons: string[];
}

function readJson(file: string) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`${file}: ${(err as Error).message}`);
  }
}

function validateCourse(dir: string, id: string) {
  const manifest = readJson(join(dir, "manifest.json"));
  const problems: string[] = [];
  if (manifest.id !== id) problems.push(`manifest id "${manifest.id}" must match folder "${id}"`);
  if (!RUNNERS.has(manifest.runnerType)) problems.push(`unknown runnerType "${manifest.runnerType}"`);

  let lessonCount = 0;
  let totalMinutes = 0;
  for (const mod of (manifest.modules ?? []) as ManifestModule[]) {
    for (const lessonId of mod.lessons) {
      const file = join(dir, "lessons", `${lessonId}.json`);
      if (!existsSync(file)) {
        problems.push(`missing lesson file lessons/${lessonId}.json`);
        continue;
      }
      const lesson = readJson(file);
      for (const field of LESSON_FIELDS) {
        if (lesson[field] === undefined) problems.push(`${lessonId}: missing "${field}"`);
      }
      if (lesson.id !== lessonId) problems.push(`${lessonId}: id mismatch`);
      if (lesson.moduleId !== mod.id) problems.push(`${lessonId}: moduleId should be "${mod.id}"`);
      totalMinutes += Number(lesson.estimatedMinutes) || 0;
      if (!Array.isArray(lesson.hints)) problems.push(`${lessonId}: hints must be an array`);
      for (const q of lesson.review ?? []) {
        if (!q.id || !Array.isArray(q.options) || !(q.answer >= 0 && q.answer < q.options.length)) {
          problems.push(`${lessonId}: review question "${q.id ?? "?"}" needs an id, options and a valid answer index`);
        }
      }
      lessonCount++;
    }
  }
  if (problems.length) throw new Error(`course "${id}" is invalid:\n  ${problems.join("\n  ")}`);

  return {
    id,
    title: manifest.title,
    language: manifest.language,
    runnerType: manifest.runnerType,
    icon: manifest.icon,
    accentColor: manifest.accentColor,
    description: manifest.description ?? "",
    moduleCount: manifest.modules.length,
    lessonCount,
    totalMinutes,
  };
}

export function buildCourseIndex(coursesDir: string) {
  const courses = readdirSync(coursesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(coursesDir, d.name, "manifest.json")))
    .map((d) => validateCourse(join(coursesDir, d.name), d.name))
    .sort((a, b) => a.totalMinutes - b.totalMinutes || a.title.localeCompare(b.title));

  const slotsFile = join(coursesDir, "slots.json");
  const installed = new Set(courses.map((c) => c.language));
  const slots = existsSync(slotsFile)
    ? (readJson(slotsFile) as { language: string }[]).filter((s) => !installed.has(s.language))
    : [];

  return { generatedAt: new Date().toISOString(), courses, slots };
}

/** Scans public/courses at dev and build time and serves/emits courses/index.json. */
export function courseIndexPlugin(coursesDir: string): Plugin {
  return {
    name: "course-index",
    configureServer(server) {
      server.watcher.add(coursesDir);
      server.middlewares.use((req, res, next) => {
        if (!req.url?.split("?")[0].endsWith("/courses/index.json")) return next();
        try {
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(JSON.stringify(buildCourseIndex(coursesDir)));
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "courses/index.json",
        source: JSON.stringify(buildCourseIndex(coursesDir)),
      });
    },
  };
}
