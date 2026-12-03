// Runs learner SQL on an in-memory SQLite database (sql.js) and grades it.
// Shared by the browser worker and the lesson verifier.

import type { Database, SqlJsStatic, SqlValue } from "sql.js";
import { stripComments } from "../grading/checks.ts";
import type { RunError, TestResult } from "../runners/types";
import { deepEqual } from "./jsSandbox.ts";
import { inspect } from "./inspect.ts";

export interface SqlRequest {
  code: string;
  mode: "run" | "grade";
  setup?: string;
  testCode?: string;
  onStream?: (stream: "stdout" | "stderr", text: string) => void;
}

export interface SqlResult {
  error: RunError | null;
  stdout: string;
  tests: TestResult[];
}

export interface ResultSet {
  columns: string[];
  rows: SqlValue[][];
}

/** Tables the sandbox starts with when there is no lesson setup. */
export const SANDBOX_SETUP = `
CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, city TEXT, joined TEXT);
CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT, price REAL);
CREATE TABLE orders (id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), product_id INTEGER REFERENCES products(id), qty INTEGER, ordered TEXT);
INSERT INTO customers VALUES (1,'Ada','London','2024-01-05'),(2,'Linus','Helsinki','2024-02-11'),(3,'Grace','New York','2024-03-20'),(4,'Alan','London','2024-04-02');
INSERT INTO products VALUES (1,'Keyboard','Hardware',49.99),(2,'Mouse','Hardware',19.5),(3,'Monitor','Hardware',189),(4,'IDE Licence','Software',89),(5,'Sticker Pack','Merch',4.25);
INSERT INTO orders VALUES (1,1,1,1,'2024-05-01'),(2,1,2,2,'2024-05-01'),(3,2,3,1,'2024-05-03'),(4,3,4,1,'2024-05-07'),(5,3,5,10,'2024-05-07'),(6,4,2,1,'2024-05-09');
`;

const MAX_PRINTED_ROWS = 200;

function show(value: SqlValue): string {
  if (value === null) return "NULL";
  if (value instanceof Uint8Array) return `<blob ${value.length} bytes>`;
  return String(value);
}

/** Formats a result set as an aligned text table followed by a row count. */
export function formatTable(set: ResultSet): string {
  const shown = set.rows.slice(0, MAX_PRINTED_ROWS).map((r) => r.map(show));
  const widths = set.columns.map((c, i) => Math.max(c.length, ...shown.map((r) => r[i].length)));
  const numeric = set.columns.map((_, i) => set.rows.length > 0 && set.rows.every((r) => typeof r[i] === "number" || r[i] === null));
  const cell = (text: string, i: number) => (numeric[i] ? text.padStart(widths[i]) : text.padEnd(widths[i]));
  const lines = [
    set.columns.map((c, i) => cell(c, i)).join(" | ").trimEnd(),
    widths.map((w) => "-".repeat(w)).join("-+-"),
    ...shown.map((r) => r.map((v, i) => cell(v, i)).join(" | ").trimEnd()),
  ];
  if (set.rows.length > MAX_PRINTED_ROWS) lines.push(`... ${set.rows.length - MAX_PRINTED_ROWS} more rows`);
  lines.push(`(${set.rows.length} row${set.rows.length === 1 ? "" : "s"})`);
  return lines.join("\n") + "\n";
}

function lineAt(code: string, offset: number): number {
  return code.slice(0, offset).split("\n").length;
}

/** Skips whitespace and comments so error lines point at the statement itself. */
function skipBlank(code: string, from: number): number {
  let i = from;
  for (;;) {
    while (i < code.length && /\s/.test(code[i])) i++;
    if (code.startsWith("--", i)) {
      while (i < code.length && code[i] !== "\n") i++;
    } else if (code.startsWith("/*", i)) {
      const end = code.indexOf("*/", i + 2);
      i = end === -1 ? code.length : end + 2;
    } else {
      return i;
    }
  }
}

function sqlError(err: unknown, line: number | null): RunError {
  const message = err instanceof Error ? err.message : String(err);
  return { type: "SQLError", message, line, traceback: line ? `Error on line ${line}: ${message}` : `Error: ${message}` };
}

/** Runs every statement in `code`, returning each result set. */
function execute(db: Database, code: string, onSet: (set: ResultSet) => void): RunError | null {
  const it = db.iterateStatements(code);
  let consumed = 0;
  try {
    for (const stmt of it) {
      const remaining = it.getRemainingSQL();
      const start = skipBlank(code, consumed);
      consumed = code.length - remaining.length;
      try {
        const columns = stmt.getColumnNames();
        const rows: SqlValue[][] = [];
        while (stmt.step()) rows.push(stmt.get());
        if (columns.length) onSet({ columns, rows });
      } catch (err) {
        return sqlError(err, lineAt(code, start));
      } finally {
        stmt.free();
      }
    }
  } catch (err) {
    return sqlError(err, lineAt(code, skipBlank(code, consumed)));
  }
  return null;
}

class AssertionFailed extends Error {}

export function runSql(SQL: SqlJsStatic, request: SqlRequest): SqlResult {
  const db = new SQL.Database();
  db.exec("PRAGMA foreign_keys = ON;");
  let stdout = "";
  const write = (text: string) => {
    stdout += text;
    request.onStream?.("stdout", text);
  };
  try {
    const setup = request.setup ?? SANDBOX_SETUP;
    if (setup.trim()) db.exec(setup);

    const sets: ResultSet[] = [];
    const error = execute(db, request.code, (set) => {
      if (sets.length) write("\n");
      sets.push(set);
      write(formatTable(set));
    });
    if (error || request.mode !== "grade" || !request.testCode) return { error, stdout, tests: [] };
    return { error: null, stdout, tests: grade(db, request, sets, stdout) };
  } finally {
    db.close();
  }
}

function grade(db: Database, request: SqlRequest, sets: ResultSet[], stdout: string): TestResult[] {
  const tests: { name: string; fn: () => void }[] = [];
  const fail = (message: string): never => {
    throw new AssertionFailed(message);
  };
  const last = () => sets.at(-1) ?? fail("Your SQL didn't return any rows. Write a SELECT query.");
  const query = (sql: string): SqlValue[][] => {
    const out = db.exec(sql);
    return out.length ? out[out.length - 1].values : [];
  };
  const sortRows = (rows: unknown[][]) => [...rows].sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  const harness = {
    test: (name: string, fn: () => void) => tests.push({ name, fn }),
    assert: (condition: unknown, message = "Not quite right yet.") => {
      if (!condition) fail(message);
    },
    eq: (actual: unknown, expected: unknown, label?: string) => {
      if (!deepEqual(actual, expected)) fail(`${label ? `${label}: e` : "E"}xpected ${inspect(expected)} but got ${inspect(actual)}.`);
    },
    /** Every result set the learner's code produced. */
    results: () => sets,
    /** Rows of the last SELECT, as arrays. */
    rows: () => last().rows,
    /** Column names of the last SELECT. */
    columns: () => last().columns,
    /** Rows of the last SELECT as objects keyed by column name. */
    objects: () => {
      const s = last();
      return s.rows.map((r) => Object.fromEntries(s.columns.map((c, i) => [c, r[i]])));
    },
    /** Compares rows ignoring order. */
    sameRows: (actual: unknown[][], expected: unknown[][]) => {
      if (!deepEqual(sortRows(actual), sortRows(expected))) {
        fail(`Expected these rows (any order):\n${formatRows(expected)}\nbut got:\n${formatRows(actual)}`);
      }
    },
    /** Runs SQL on the database after the learner's code and returns the rows. */
    query,
    count: (table: string) => Number(query(`SELECT COUNT(*) FROM ${table}`)[0]?.[0] ?? 0),
    output: () => stdout,
    source: stripComments(request.code, "sql"),
    rawSource: request.code,
  };
  try {
    new Function(...Object.keys(harness), `"use strict";\n${request.testCode}`)(...Object.values(harness));
  } catch (err) {
    return [{ name: "Tests", passed: false, message: `Test setup failed: ${err instanceof Error ? err.message : String(err)}` }];
  }
  return tests.map((t) => {
    try {
      t.fn();
      return { name: t.name, passed: true, message: "" };
    } catch (err) {
      const message = err instanceof AssertionFailed ? err.message : err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      return { name: t.name, passed: false, message };
    }
  });
}

function formatRows(rows: unknown[][]): string {
  if (!rows.length) return "  (no rows)";
  return rows.slice(0, 12).map((r) => "  " + inspect(r)).join("\n") + (rows.length > 12 ? `\n  ... ${rows.length - 12} more` : "");
}
