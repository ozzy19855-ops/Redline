// Downloads the clang toolchain once (about 27 MB from the npm registry), verifies it,
// keeps it in IndexedDB for offline use, and builds a precompiled header.

import meta from "../vendor/yowaspClang.meta.json";
import type { CppToolchain, RunClang } from "./cppCore";
import { CPP_FLAGS, PCH_SOURCE } from "./cppHarness";

const DB_NAME = "redline-cpp";
const STORE = "files";
const TARBALL_BYTES = 26_954_747;

type Progress = (detail: string) => void;

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idb<T>(db: IDBDatabase | null, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  if (!db) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    try {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function removeStale(db: IDBDatabase | null, keep: string[]) {
  const keys = (await idb<IDBValidKey[]>(db, "readonly", (s) => s.getAllKeys())) ?? [];
  await Promise.all(keys.filter((k) => !keep.includes(String(k))).map((k) => idb(db, "readwrite", (s) => s.delete(k))));
}

async function sha512(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-512", bytes as BufferSource));
  let bin = "";
  for (const b of digest) bin += String.fromCharCode(b);
  return "sha512-" + btoa(bin);
}

async function download(progress: Progress): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(meta.tarball);
  } catch {
    throw new Error("Couldn't download the C++ compiler. Connect to the internet once to set it up; after that it works offline.");
  }
  if (!response.ok || !response.body) throw new Error(`Couldn't download the C++ compiler (HTTP ${response.status}).`);
  const total = Number(response.headers.get("content-length")) || TARBALL_BYTES;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let lastShown = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    const percent = Math.min(99, Math.floor((received / total) * 100));
    if (percent !== lastShown) {
      lastShown = percent;
      progress(`Downloading the C++ compiler (one-time, 27 MB): ${percent}%`);
    }
  }
  const bytes = new Uint8Array(received);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  if ((await sha512(bytes)) !== meta.integrity) throw new Error("The downloaded C++ compiler failed its integrity check. Try again.");
  return bytes;
}

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Reads the files under package/gen/ out of an npm tarball. */
function untar(tar: Uint8Array): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  const text = new TextDecoder();
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const field = (start: number, len: number) => text.decode(header.subarray(start, start + len)).replace(/\0[\s\S]*$/, "");
    const prefix = field(345, 155);
    const name = (prefix ? prefix + "/" : "") + field(0, 100);
    const size = parseInt(field(124, 12).trim() || "0", 8);
    const type = String.fromCharCode(header[156] || 48);
    offset += 512;
    if ((type === "0" || type === "\0") && name.startsWith("package/gen/")) files.set(name.slice("package/gen/".length), tar.slice(offset, offset + size));
    offset += Math.ceil(size / 512) * 512;
  }
  return files;
}

let loading: Promise<CppToolchain> | null = null;

export function loadCppToolchain(progress: Progress): Promise<CppToolchain> {
  loading ??= load(progress).catch((err) => {
    loading = null;
    throw err;
  });
  return loading;
}

async function load(progress: Progress): Promise<CppToolchain> {
  const db = await openDb();
  const compileFlags = CPP_FLAGS.filter((f) => !f.startsWith("-Wl,"));
  const pchKey = `pch:${meta.version}:${(await sha512(new TextEncoder().encode(PCH_SOURCE + compileFlags.join(" ")))).slice(7, 27)}`;
  const tgzKey = `tgz:${meta.version}`;
  removeStale(db, [tgzKey, pchKey]).catch(() => {});

  progress("Starting the C++ compiler…");
  let tgz = await idb<Uint8Array>(db, "readonly", (s) => s.get(tgzKey));
  if (!tgz) {
    tgz = await download(progress);
    await idb(db, "readwrite", (s) => s.put(tgz, tgzKey));
  }
  progress("Unpacking the C++ compiler…");
  const files = untar(await gunzip(tgz));
  (globalThis as { __redlineClangFetch?: (name: string) => Promise<Response> }).__redlineClangFetch = async (name) => {
    const data = files.get(name);
    if (!data) throw new Error(`Missing compiler file: ${name}`);
    return new Response(data as BodyInit, { headers: { "Content-Type": name.endsWith(".wasm") ? "application/wasm" : "application/octet-stream" } });
  };
  const clang = await import("../vendor/yowaspClang.js");
  await clang.runLLVM(null, {}, { fetchProgress: () => {} });
  files.clear();
  const runClang = clang.runClang as RunClang;

  let pch = await idb<Uint8Array>(db, "readonly", (s) => s.get(pchKey));
  if (!pch) {
    progress("Preparing the C++ standard library (one-time, up to a minute)…");
    const out = (await runClang(["clang++", ...compileFlags, "-x", "c++-header", "redline.h", "-o", "redline.pch"], { "redline.h": PCH_SOURCE }, { decodeASCII: false })) ?? {};
    const built = out["redline.pch"];
    if (!(built instanceof Uint8Array)) throw new Error("Couldn't prepare the C++ standard library.");
    pch = built;
    await idb(db, "readwrite", (s) => s.put(pch, pchKey));
  }
  return { runClang, pch };
}
