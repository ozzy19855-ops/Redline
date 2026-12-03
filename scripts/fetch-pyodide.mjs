#!/usr/bin/env node
// Places a verified copy of the Pyodide runtime in public/pyodide/.
// Order of sources: existing files -> node_modules/pyodide -> npm registry tarball.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "314.0.8";
const TARBALL = `https://registry.npmjs.org/pyodide/-/pyodide-${VERSION}.tgz`;
const TARBALL_INTEGRITY =
  "sha512-74Wq1kXOC+CCEzAfxuRAO701nAcCMLjf8NrwvWpu8S41dVMXwXmLQ05dYB+F4e46AdnGo0oq7YHSVUpHsoarLQ==";

const ASSETS = {
  "pyodide.js": "d4e1e0f06c29162eadf0c3f323c746884242b257d1faa94760442a4ac929e9a1",
  "pyodide.mjs": "1bb8cc14f9405aaa7cd4e00c12edd0a8539de9cc026618d6ee5a9663f367dc70",
  "pyodide.asm.mjs": "22514b8be6980e28a02c8b1d6387ce8dfe666fc4edf8d547cff5dce29ff4d972",
  "pyodide.asm.wasm": "e14d49ceca9b4a0e274ea918f3a898de2d3880b6e5573a6cfe1a2267ecc70329",
  "python_stdlib.zip": "2bd3394a145bfbbe5bbc9d9d6ab9136abbb986c6fef6c142b3a2962227aa5c28",
  "pyodide-lock.json": "5dc2fc119108bc148c7457dc86e7675b5c87e1cafd420b9c34c1eaef7b36c010",
};

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "pyodide");
const localPkg = join(root, "node_modules", "pyodide");

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const log = (msg) => console.log(`[pyodide] ${msg}`);

function verified(dir) {
  return Object.entries(ASSETS).every(([name, hash]) => {
    const file = join(dir, name);
    return existsSync(file) && sha256(readFileSync(file)) === hash;
  });
}

function writeVerified(name, data) {
  const actual = sha256(data);
  if (actual !== ASSETS[name]) {
    throw new Error(`checksum mismatch for ${name}: expected ${ASSETS[name]}, got ${actual}`);
  }
  writeFileSync(join(outDir, name), data);
}

// Minimal ustar reader: enough for npm tarballs.
function untar(buffer) {
  const files = new Map();
  let offset = 0;
  let longName = null;
  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const field = (start, len) => header.subarray(start, start + len).toString("utf8").replace(/\0.*$/s, "");
    const size = parseInt(field(124, 12).trim() || "0", 8);
    const type = String.fromCharCode(header[156] || 48);
    const prefix = field(345, 155);
    let name = longName ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
    longName = null;
    const body = buffer.subarray(offset + 512, offset + 512 + size);
    if (type === "L") longName = body.toString("utf8").replace(/\0.*$/s, "");
    else if (type === "0" || type === "\0") files.set(name, Buffer.from(body));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

async function fromRegistry() {
  log(`downloading ${TARBALL}`);
  const res = await fetch(TARBALL);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const tgz = Buffer.from(await res.arrayBuffer());
  const integrity = "sha512-" + createHash("sha512").update(tgz).digest("base64");
  if (integrity !== TARBALL_INTEGRITY) throw new Error("tarball integrity check failed");
  const files = untar(gunzipSync(tgz));
  for (const name of Object.keys(ASSETS)) {
    const data = files.get(`package/${name}`);
    if (!data) throw new Error(`${name} missing from tarball`);
    writeVerified(name, data);
  }
}

function fromNodeModules() {
  const pkgJson = join(localPkg, "package.json");
  if (!existsSync(pkgJson)) return false;
  if (JSON.parse(readFileSync(pkgJson, "utf8")).version !== VERSION) return false;
  if (!verified(localPkg)) return false;
  for (const name of Object.keys(ASSETS)) copyFileSync(join(localPkg, name), join(outDir, name));
  log("copied from node_modules/pyodide");
  return true;
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  if (verified(outDir)) {
    log(`runtime ${VERSION} present and verified`);
    return;
  }
  if (!fromNodeModules()) await fromRegistry();
  if (!verified(outDir)) throw new Error("verification failed after install");
  log(`runtime ${VERSION} installed to public/pyodide/`);
}

main().catch((err) => {
  console.error(`[pyodide] ${err.message}`);
  process.exit(1);
});
