/* phone.ts — the only two things this app keeps on the phone (besides the login):

   1. HELD: entries the database hasn't confirmed yet. Written the moment you make them and
      removed the moment the database confirms, so no signal (or a closed app) loses nothing.
   2. COPY: a read-only copy of your plan and recent sessions, so the app opens with no signal.

   Both belong to one account and are wiped when you sign out. Everything here is allowed
   to fail (storage full or switched off): then `working()` is false and the app says so. */

export interface Held { key: string; kind: string; label: string; data: unknown; order: number }
interface HeldRow extends Held { id: string; user: string }

/** What to call the thing you're holding. */
export const HERE = typeof matchMedia === "function" && matchMedia("(hover: hover)").matches ? "this computer" : "this phone";
const DB = "fat2fit", OPEN_TIMEOUT_MS = 3000;
let opening: Promise<IDBDatabase> | null = null;
let ok = true;
export const working = () => ok;

function open(): Promise<IDBDatabase> {
  return (opening ||= new Promise<IDBDatabase>((resolve, reject) => {
    // Safari has been known never to answer the first open after launch.
    const late = setTimeout(() => reject(new Error("The phone's storage didn't answer.")), OPEN_TIMEOUT_MS);
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("held", { keyPath: "id" }).createIndex("user", "user");
      r.result.createObjectStore("copy", { keyPath: "user" });
    };
    r.onsuccess = () => {
      clearTimeout(late);
      r.result.onclose = () => { opening = null; };          // iOS can close it in the background
      r.result.onversionchange = () => { r.result.close(); opening = null; };
      resolve(r.result);
    };
    r.onerror = () => { clearTimeout(late); reject(r.error); };
  }).catch((e) => { opening = null; throw e; }));
}

/** One transaction. Resolves when it is safely written, not just accepted. */
async function run<T>(store: "held" | "copy", mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = work(tx.objectStore(store));
        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    } catch (e) {
      opening = null;
      if (attempt >= 1) throw e;   // one more go with a fresh connection
    }
  }
}
/** Writes happen one after another, so an older value can never land on top of a newer one. */
let line: Promise<unknown> = Promise.resolve();
function inLine(work: () => Promise<unknown>, after?: (worked: boolean) => void): Promise<void> {
  const done = line.then(work).then(() => { ok = true; after?.(true); }, () => { ok = false; after?.(false); });
  line = done;
  return done;
}

let last = 0;
export function hold(user: string, h: Omit<Held, "order">, after?: (worked: boolean) => void): Promise<void> {
  last = Math.max(Date.now(), last + 1);
  const row: HeldRow = { ...h, data: structuredClone(h.data), id: user + "|" + h.key, user, order: last };
  return inLine(() => run("held", "readwrite", (s) => s.put(row)), after);
}
export function release(user: string, key: string): Promise<void> {
  return inLine(() => run("held", "readwrite", (s) => s.delete(user + "|" + key)));
}
/** Oldest first, or null if the phone's storage didn't answer. */
export async function held(user: string): Promise<Held[] | null> {
  await line;
  try {
    const rows = (await run<HeldRow[]>("held", "readonly", (s) => s.index("user").getAll(user) as IDBRequest<HeldRow[]>)) || [];
    return rows.sort((a, b) => a.order - b.order);
  } catch { ok = false; return null; }
}
export function keepCopy(user: string, data: unknown): Promise<void> {
  return inLine(() => run("copy", "readwrite", (s) => s.put({ user, at: Date.now(), data })));
}
export async function copyOf(user: string): Promise<{ at: number; data: unknown } | null> {
  try { return (await run<{ at: number; data: unknown }>("copy", "readonly", (s) => s.get(user) as IDBRequest<{ at: number; data: unknown }>)) || null; }
  catch { ok = false; return null; }
}
/** Signing out: nothing of this account stays on the phone. */
export async function wipe(user: string): Promise<void> {
  await inLine(() => run("copy", "readwrite", (s) => s.delete(user)));
  const rows = (await held(user)) || [];
  await inLine(() => run("held", "readwrite", (s) => { for (const r of rows) s.delete(user + "|" + r.key); }));
}
/** Ask the phone not to clear this app's storage when it's short of space. */
export function askToKeep(): void { void navigator.storage?.persist?.().catch(() => false); }
