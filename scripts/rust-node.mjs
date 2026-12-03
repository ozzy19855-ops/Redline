// Local rustc executor for the Rust runner, used by the lesson verifier.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runRust } from "../src/workers/rustCore.ts";

function execute(source) {
  const dir = mkdtempSync(join(tmpdir(), "redline-rust-"));
  try {
    writeFileSync(join(dir, "main.rs"), source);
    const build = spawnSync("rustc", ["--edition", "2021", "-C", "debuginfo=0", "main.rs", "-o", "prog"], { cwd: dir, encoding: "utf8" });
    if (build.status !== 0) return { compiled: false, stdout: "", stderr: build.stderr };
    const run = spawnSync(join(dir, "prog"), [], { cwd: dir, encoding: "utf8", timeout: 10000, env: { RUST_BACKTRACE: "0" } });
    return { compiled: true, stdout: run.stdout ?? "", stderr: run.stderr ?? "", timedOut: run.error?.code === "ETIMEDOUT" };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function runRustNode(request) {
  return runRust(async (source) => execute(source), request);
}
