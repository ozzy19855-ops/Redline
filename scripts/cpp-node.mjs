// Node toolchain for the C++ runner, used by the lesson verifier.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCpp } from "../src/workers/cppCore.ts";
import { CPP_FLAGS, PCH_SOURCE } from "../src/workers/cppHarness.ts";

let toolchain = null;

async function load() {
  const { runClang, runLLVM, version } = await import("@yowasp/clang");
  await runLLVM(null, {}, { fetchProgress: () => {} });
  const quiet = { stdout: () => {}, stderr: (b) => b && process.stderr.write(Buffer.from(b)), fetchProgress: () => {} };
  const compileFlags = CPP_FLAGS.filter((f) => !f.startsWith("-Wl,"));
  const key = createHash("sha256").update(version + PCH_SOURCE + compileFlags.join(" ")).digest("hex").slice(0, 16);
  const cached = join(tmpdir(), `redline-cpp-${key}.pch`);
  let pch;
  if (existsSync(cached)) pch = new Uint8Array(readFileSync(cached));
  else {
    const out = await runClang(["clang++", ...compileFlags, "-x", "c++-header", "redline.h", "-o", "redline.pch"], { "redline.h": PCH_SOURCE }, quiet);
    pch = out["redline.pch"];
    writeFileSync(cached, pch);
  }
  return { runClang, pch };
}

export async function runCppNode(request) {
  toolchain ??= await load();
  return runCpp(toolchain, request);
}
