// Caches large runtime assets in IndexedDB so repeat cold starts skip the network/disk fetch.

const DB_NAME = "redline-runtime";
const STORE = "assets";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

interface Entry {
  bytes: ArrayBuffer;
  type: string;
}

/**
 * Wraps fetch so requests for files under `prefix` are served from IndexedDB,
 * keyed by `version`. Falls back to plain fetch whenever IndexedDB is unavailable.
 */
export async function installAssetCache(prefix: string, version: string) {
  let db: IDBDatabase;
  try {
    db = await openDb();
  } catch {
    return;
  }
  const nativeFetch = self.fetch.bind(self);

  tx<IDBValidKey[]>(db, "readonly", (s) => s.getAllKeys())
    .then((keys) => {
      const stale = keys.filter((k) => !String(k).startsWith(`${version}:`));
      return Promise.all(stale.map((k) => tx(db, "readwrite", (s) => s.delete(k))));
    })
    .catch(() => {});

  self.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(prefix)) return nativeFetch(input, init);

    const key = `${version}:${url.slice(prefix.length)}`;
    try {
      const hit = await tx<Entry | undefined>(db, "readonly", (s) => s.get(key));
      if (hit) {
        const type = key.endsWith(".wasm") ? "application/wasm" : hit.type;
        return new Response(hit.bytes, { headers: { "Content-Type": type } });
      }
    } catch {
      /* cache miss path below */
    }

    const res = await nativeFetch(input, init);
    if (res.ok) {
      const copy = res.clone();
      copy
        .arrayBuffer()
        .then((bytes) => {
          const type = copy.headers.get("Content-Type") ?? "application/octet-stream";
          return tx(db, "readwrite", (s) => s.put({ bytes, type } satisfies Entry, key));
        })
        .catch(() => {});
    }
    return res;
  };
}
