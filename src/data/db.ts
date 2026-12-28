/* db.ts — the handful of database calls the app makes. Each one insists on a confirmation. */
import { needLogin, supabase } from "../lib/supabase";

export type Row = Record<string, unknown>;
export type DbError = Error & { code?: string };
const PAGE = 1000;

export function dbError(e: { message: string; code?: string }): DbError { const x = new Error(e.message) as DbError; x.code = e.code; return x; }
export const isClash = (e: unknown) => (e as DbError).code === "23505";        // that row already exists
export const isOrphan = (e: unknown) => (e as DbError).code === "23503";       // the row it belongs to is gone
/** The table or column doesn't exist = the database update hasn't been run. */
function isMissing(e: unknown): boolean { return ["PGRST205", "PGRST204", "42P01", "42703"].includes((e as DbError)?.code || ""); }

/** Insert-or-update one row and insist the database hands it back (= confirmed). */
export async function upsertOne(table: string, row: Row, onConflict: string): Promise<Row> {
  await needLogin();
  const { data, error } = await supabase.from(table).upsert(row, { onConflict }).select();
  if (error) throw dbError(error);
  if (!data || data.length !== 1) throw new Error("The database didn't confirm the save.");
  return data[0] as Row;
}
/** The same for many rows, 500 at a time. Hands back the rows as the database has them. */
export async function upsertMany(table: string, rows: Row[], onConflict: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    await needLogin();
    const chunk = rows.slice(i, i + 500);
    const { data, error } = await supabase.from(table).upsert(chunk, { onConflict }).select();
    if (error) throw dbError(error);
    if (!data || data.length !== chunk.length) throw new Error("The database didn't confirm every row.");
    out.push(...(data as Row[]));
  }
  return out;
}
/** Delete the rows that match every value. Fine if there are none: gone is gone. */
export async function deleteWhere(table: string, match: Record<string, string | number>): Promise<void> {
  if (!Object.keys(match).length) throw new Error("Refusing to delete without saying what.");
  await needLogin();
  let q = supabase.from(table).delete();
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  const { error } = await q.select("id");
  if (error) throw dbError(error);
}
/** Delete everything dated on or before `until`. Row Level Security keeps it to your own rows. */
export async function deleteUpTo(table: string, column: string, until: string, where: { only?: Record<string, string>; not?: Record<string, string> } = {}): Promise<void> {
  await needLogin();
  let q = supabase.from(table).delete().lte(column, until);
  for (const [k, v] of Object.entries(where.only || {})) q = q.eq(k, v);
  for (const [k, v] of Object.entries(where.not || {})) q = q.neq(k, v);
  const { error } = await q;
  if (error) throw dbError(error);
}
export async function findId(table: string, match: Record<string, string | number>): Promise<string | null> {
  let q = supabase.from(table).select("id");
  for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
  const { data, error } = await q.limit(1);
  if (error) throw dbError(error);
  return data?.[0] ? String(data[0].id) : null;
}

/** Read every row of a table (in pages, so nothing is cut off past 1000 rows). */
export async function fetchAll(table: string, orderBy: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select("*").order(orderBy, { ascending: true }).order(table === "user_settings" ? "user_id" : "id").range(from, from + PAGE - 1);
    if (error) throw Object.assign(dbError(error), { message: table + ": " + error.message });
    out.push(...((data || []) as Row[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}
/** Like fetchAll, but null when the table isn't there yet. */
export async function fetchIfThere(table: string, orderBy: string): Promise<Row[] | null> {
  try { return await fetchAll(table, orderBy); } catch (e) { if (isMissing(e)) return null; throw e; }
}
