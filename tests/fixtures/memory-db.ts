/* A database made of lists in memory, so tests can run the app's real data code. In a test:
     vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
     vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
     vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database); */
type Row = Record<string, unknown>;
export const db = { tables: {} as Record<string, Row[]> };

const t = (name: string) => (db.tables[name] ||= []);
const put = (name: string, row: Row, on: string) => {
  const keys = on.split(","), i = t(name).findIndex((r) => keys.every((k) => String(r[k]) === String(row[k])));
  const next = structuredClone({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...(i >= 0 ? t(name)[i] : {}), ...row });
  if (i >= 0) t(name)[i] = next; else t(name).push(next);
  return next;
};
const drop = (name: string, gone: (r: Row) => boolean) => { const out = t(name).filter(gone); db.tables[name] = t(name).filter((r) => !gone(r)); if (name === "workouts") db.tables.sets = t("sets").filter((x) => !out.some((w) => w.id === x.workout_id)); };

export const database = {
  isClash: () => false, isOrphan: () => false, findId: async () => null,
  fetchAll: async (name: string) => structuredClone(t(name)), fetchIfThere: async (name: string) => structuredClone(t(name)),
  upsertOne: async (name: string, row: Row, on: string) => put(name, row, on), upsertMany: async (name: string, rows: Row[], on: string) => rows.map((r) => put(name, r, on)),
  deleteWhere: async (name: string, m: Row) => drop(name, (r) => Object.entries(m).every(([k, v]) => String(r[k]) === String(v))),
  deleteUpTo: async (name: string, col: string, until: string, w: { only?: Row; not?: Row } = {}) => drop(name, (r) => String(r[col]) <= until && Object.entries(w.only || {}).every(([k, v]) => r[k] === v) && Object.entries(w.not || {}).every(([k, v]) => r[k] !== v)),
};
export const phone = { HERE: "this phone", working: () => true, hold: async (_u: string, _h: unknown, done: (ok: boolean) => void) => done(true), release: async () => {}, held: async () => [], copyOf: async () => null, keepCopy: async () => {}, wipe: async () => {} };
export const supabase = { needLogin: async () => {}, forgetLogin: async () => {}, friendlyError: (e: Error) => e.message, isNoConnection: () => false, supabase: {} };
