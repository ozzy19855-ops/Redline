// TypeScript lessons: type-check with the real compiler, strip the types (keeping line
// numbers) and run the result in the JavaScript sandbox.

import type ts from "typescript";
import { transform } from "sucrase";
import type { RunError } from "../runners/types.ts";
import { runSandbox, type SandboxRequest, type SandboxResult } from "./jsSandbox.ts";

export type TypeScriptApi = typeof ts;

/** Globals the sandbox provides, beyond the ES2023 library. */
const GLOBALS = `
interface Console { log(...data: any[]): void; error(...data: any[]): void; warn(...data: any[]): void; info(...data: any[]): void; table(data: any): void; }
declare var console: Console;
declare function prompt(message?: string): string | null;
declare function setTimeout(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number;
declare function clearTimeout(id: number | undefined): void;
declare function setInterval(handler: (...args: any[]) => void, timeout?: number, ...args: any[]): number;
declare function clearInterval(id: number | undefined): void;
declare function structuredClone<T>(value: T): T;
declare function queueMicrotask(callback: () => void): void;
`;

export interface TypeCheck {
  /** Code appended after the learner's code for this check only. */
  code: string;
  /** true if the snippet must be rejected by the type checker. */
  error: boolean;
  message: string;
}

export type TsRequest = SandboxRequest;

/**
 * Type checks live in a lesson's testCode as whole-line calls:
 *   rejects(`twice("4")`, "Strings are rejected: twice takes a number");
 *   accepts(`twice(4)`, "Numbers are accepted");
 * They're compiled together with the learner's code instead of being run.
 */
export function splitTypeChecks(testCode: string): { testCode: string; checks: TypeCheck[] } {
  const checks: TypeCheck[] = [];
  const rest = testCode.replace(/^[ \t]*(rejects|accepts)\(`([\s\S]*?)`,\s*"((?:[^"\\]|\\.)*)"\);?[ \t]*$/gm, (_, kind, code, message) => {
    checks.push({ code, error: kind === "rejects", message: message.replace(/\\"/g, '"') });
    return "";
  });
  return { testCode: rest, checks };
}

export class TypeScriptChecker {
  private readonly ts: TypeScriptApi;
  private readonly libFiles: Map<string, ts.SourceFile>;
  private readonly options: ts.CompilerOptions;

  constructor(api: TypeScriptApi, libText: string) {
    this.ts = api;
    this.options = {
      target: api.ScriptTarget.ES2022,
      strict: true,
      noEmit: true,
      noLib: true,
      noImplicitOverride: true,
      useUnknownInCatchVariables: true,
      skipLibCheck: true,
      types: [],
    };
    this.libFiles = new Map([
      ["lib.d.ts", api.createSourceFile("lib.d.ts", libText, api.ScriptTarget.ES2022, true)],
      ["globals.d.ts", api.createSourceFile("globals.d.ts", GLOBALS, api.ScriptTarget.ES2022, true)],
    ]);
  }

  /** Type errors in `code`, as { line, message } (1-based lines). */
  check(code: string): { line: number; message: string }[] {
    const api = this.ts;
    const main = api.createSourceFile("main.ts", code, api.ScriptTarget.ES2022, true);
    const files = new Map(this.libFiles);
    files.set("main.ts", main);
    const host: ts.CompilerHost = {
      getSourceFile: (name) => files.get(name.replace(/^\//, "")),
      getDefaultLibFileName: () => "lib.d.ts",
      writeFile: () => {},
      getCurrentDirectory: () => "/",
      getCanonicalFileName: (f) => f,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => "\n",
      fileExists: (name) => files.has(name.replace(/^\//, "")),
      readFile: () => undefined,
      getDirectories: () => [],
    };
    const program = api.createProgram(["lib.d.ts", "globals.d.ts", "main.ts"], this.options, host);
    const diagnostics = [...program.getSyntacticDiagnostics(main), ...program.getSemanticDiagnostics(main)];
    return diagnostics.map((d) => {
      const line = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : 0;
      return { line, message: api.flattenDiagnosticMessageText(d.messageText, " ") };
    });
  }
}

/** Removes type syntax without moving any code to a different line. */
export function stripTypes(code: string): string {
  return transform(code, { transforms: ["typescript"], disableESTransforms: true, keepUnusedImports: false }).code;
}

function typeError(errors: { line: number; message: string }[], codeLines: number): RunError {
  const first = errors[0];
  const line = first.line >= 1 && first.line <= codeLines ? first.line : null;
  const listed = errors.slice(0, 8).map((e) => (e.line ? `line ${e.line}: ${e.message}` : e.message));
  return { type: "TypeCheck", message: first.message, line, traceback: listed.join("\n") };
}

export async function runTypeScript(checker: TypeScriptChecker, request: TsRequest): Promise<SandboxResult> {
  const codeLines = request.code.split("\n").length;
  const errors = checker.check(request.code);
  if (errors.length) return { error: typeError(errors, codeLines), stdout: "", tests: [] };

  let js: string;
  try {
    js = stripTypes(request.code);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: { type: "SyntaxError", message, line: null, traceback: message }, stdout: "", tests: [] };
  }
  const { testCode, checks } = splitTypeChecks(request.testCode ?? "");
  const result = await runSandbox({ ...request, testCode, code: js, sourceText: request.code });
  if (request.mode !== "grade" || !checks.length) return result;

  const tests = [...result.tests];
  for (const tc of checks) {
    const found = checker.check(request.code + "\n" + tc.code).length > 0;
    tests.push({ name: tc.message.split(":")[0], passed: found === tc.error, message: found === tc.error ? "" : tc.message });
  }
  return { ...result, tests };
}
