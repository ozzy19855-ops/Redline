// Tiny promise wrapper around a single IndexedDB object store.

const DB_NAME = "redline";
const STORE = "kv";

let dbPromise: Promise<IDBDatabase> | null = null;

function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function request<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest) {
  const database = await db();
  return new Promise<T>((resolve, reject) => {
    const req = fn(database.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

export const kv = {
  get: <T>(key: string) => request<T | undefined>("readonly", (s) => s.get(key)),
  set: (key: string, value: unknown) => request<IDBValidKey>("readwrite", (s) => s.put(value, key)),
};
