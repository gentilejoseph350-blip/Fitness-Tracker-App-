/* Export / import of ALL your data.

   Export reads straight from the database (not from what's in memory), so the file is
   proof of what the database actually holds.
   Import restores a file made by this export. It adds or overwrites rows; it never
   deletes anything. Backups from the OLD (pre-database) app are a different format and
   are refused with a clear message rather than half-imported. */
import { supabase } from "../lib/supabase";
import { getUserId, needsStage1, needsUpdate } from "./store";
import { fetchAll, fetchIfThere } from "./db";

/* Format 3 added the plan, its changes and the chat; format 4 added check-in results, set
   notes and settings. Older files still import: the tables they don't have are simply
   treated as empty. */
export const EXPORT_FORMAT = 4;
const TABLES = [
  { name: "user_settings", order: "user_id" },
  { name: "workouts", order: "created_at" },
  { name: "sets", order: "created_at" },
  { name: "bodyweight", order: "measured_on" },
  { name: "one_rep_maxes", order: "recorded_at" },
  { name: "plans", order: "created_at" },
  { name: "plan_changes", order: "created_at" },
  { name: "chat_messages", order: "created_at" },
  { name: "check_ins", order: "created_at" },
] as const;
/** Tables that came later, and the export format each first appeared in. */
const ADDED_IN: Record<string, number> = { plans: 3, plan_changes: 3, chat_messages: 3, check_ins: 4 };
type TableName = (typeof TABLES)[number]["name"];
type Row = Record<string, unknown>;

export interface ExportFile {
  app: "training-ledger";
  format: number;
  exportedAt: string;
  appVersion: string;
  counts: Record<TableName, number>;
  tables: Record<TableName, Row[]>;
}

export async function buildExport(): Promise<ExportFile> {
  const tables = {} as Record<TableName, Row[]>;
  const counts = {} as Record<TableName, number>;
  for (const t of TABLES) {
    tables[t.name] = ADDED_IN[t.name] ? (await fetchIfThere(t.name, t.order)) || [] : await fetchAll(t.name, t.order);
    counts[t.name] = tables[t.name].length;
  }
  return { app: "training-ledger", format: EXPORT_FORMAT, exportedAt: new Date().toISOString(), appVersion: __APP_VERSION__, counts, tables };
}

export function exportFileName(): string {
  return "fat2fit-export-" + new Date().toISOString().slice(0, 10) + ".json";
}

/** Hand the file to the user. On iPhone the share sheet ("Save to Files") is the reliable
    route from a home-screen app; elsewhere a normal download. Must be called from a tap. */
export async function deliverFile(json: string, name: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([json], name, { type: "application/json" });
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (isApple && nav.canShare && nav.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return "shared"; }
    catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; /* fall through to download */ }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "downloaded";
}

// ---------------- import ----------------
const COLUMNS: Record<TableName, string[]> = {
  user_settings: ["current_week", "rounding_kg", "coach_notes", "prefs"],
  workouts: ["id", "plan_version", "plan_session_key", "performed_on", "completed", "completed_at", "notes", "conditioning_format", "title", "session_type", "plan_snapshot", "minutes", "effort", "created_at"],
  sets: ["id", "workout_id", "kind", "exercise", "segment_index", "set_index", "weight_kg", "reps", "seconds", "distance_m", "done", "effort", "note", "created_at"],
  bodyweight: ["measured_on", "weight_kg", "created_at"],
  one_rep_maxes: ["id", "lift", "kg", "source", "recorded_at", "created_at"],
  plans: ["id", "name", "starts_on", "ends_on", "doc", "activated_at", "created_at"],
  plan_changes: ["id", "plan_id", "kind", "payload", "effective_from", "effective_to", "summary", "source", "undone_at", "created_at"],
  chat_messages: ["id", "role", "content", "actions", "created_at"],
  check_ins: ["id", "measured_on", "kind", "result", "note", "created_at"],
};

function pick(row: Row, cols: string[], userId: string): Row {
  const out: Row = { user_id: userId };
  for (const c of cols) if (c in row) out[c] = row[c];
  return out;
}

/** Check a file before anything is sent. Returns the parsed file and row counts. */
export function parseImport(text: string): ExportFile {
  let obj: unknown;
  try { obj = JSON.parse(text); } catch { throw new Error("That file isn't valid JSON."); }
  const o = obj as Partial<ExportFile> & { data?: { logs?: unknown }; logs?: unknown };
  if (o && (o.data?.logs || o.logs)) {
    throw new Error("This is a backup from the OLD app (before the database). Importing those isn't supported yet — keep the file safe; it can be converted later.");
  }
  if ((o as { app?: string })?.app === "fat2fit") throw new Error("That's a plan file, not a data export. Load it under “Training plan” instead.");
  if (!o || o.app !== "training-ledger" || !o.tables || typeof o.format !== "number") throw new Error("That isn't an export file from this app.");
  if (o.format > EXPORT_FORMAT) throw new Error("That file was made by a newer version of the app. Update the app first.");
  if (o.format < 2) throw new Error("That export is too old to import.");
  for (const [name, from] of Object.entries(ADDED_IN)) if (o.format < from) (o.tables as Record<string, Row[]>)[name] = [];
  for (const t of TABLES) if (!Array.isArray(o.tables[t.name])) throw new Error("The file is missing the " + t.name + " table.");
  return o as ExportFile;
}

async function upsertChunks(table: TableName, rows: Row[], onConflict: string) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { data, error } = await supabase.from(table).upsert(chunk, { onConflict }).select("user_id");
    if (error) throw new Error(table + ": " + error.message);
    if (!data || data.length !== chunk.length) throw new Error(table + ": the database didn't confirm every row.");
  }
}

/** Write an export file's rows into the database. Rows that already exist (same
    session / same set / same day) are matched and overwritten, not duplicated. */
export async function runImport(file: ExportFile): Promise<Record<TableName, number>> {
  const userId = getUserId();
  if (!userId) throw new Error("Not signed in.");
  const t = file.tables;
  if ((needsUpdate() && file.format > 2) || (needsStage1() && file.format > 3)) throw new Error("Run the database update first (see the Today screen), then import this file.");

  // Current database contents, to match rows by meaning rather than by id.
  const existingW = await fetchAll("workouts", "created_at");
  const wByNatural = new Map(existingW.map((r) => [r.plan_version + "|" + r.plan_session_key, String(r.id)]));
  const existingS = await fetchAll("sets", "created_at");
  const sByNatural = new Map(existingS.map((r) => [r.workout_id + "|" + r.kind + "|" + r.exercise + "|" + r.set_index, String(r.id)]));

  const workoutIdMap = new Map<string, string>();
  const workouts = t.workouts.map((r) => {
    const row = pick(r, COLUMNS.workouts, userId);
    const match = r.plan_session_key != null ? wByNatural.get(r.plan_version + "|" + r.plan_session_key) : undefined;
    if (match) row.id = match;
    workoutIdMap.set(String(r.id), String(row.id));
    return row;
  });
  const sets = t.sets.map((r) => {
    const row = pick(r, COLUMNS.sets, userId);
    const wid = workoutIdMap.get(String(r.workout_id));
    if (!wid) throw new Error("A set in the file points at a workout that isn't in the file.");
    row.workout_id = wid;
    const match = sByNatural.get(wid + "|" + r.kind + "|" + r.exercise + "|" + r.set_index);
    if (match) row.id = match;
    return row;
  });

  if (t.user_settings[0]) await upsertChunks("user_settings", [pick(t.user_settings[0], COLUMNS.user_settings, userId)], "user_id");
  await upsertChunks("plans", t.plans.map((r) => pick(r, COLUMNS.plans, userId)), "id");
  await upsertChunks("plan_changes", t.plan_changes.map((r) => pick(r, COLUMNS.plan_changes, userId)), "id");
  await upsertChunks("workouts", workouts, "id");
  await upsertChunks("sets", sets, "id");
  await upsertChunks("bodyweight", t.bodyweight.map((r) => pick(r, COLUMNS.bodyweight, userId)), "user_id,measured_on");
  await upsertChunks("one_rep_maxes", t.one_rep_maxes.map((r) => pick(r, COLUMNS.one_rep_maxes, userId)), "id");
  await upsertChunks("chat_messages", t.chat_messages.map((r) => pick(r, COLUMNS.chat_messages, userId)), "id");

  await upsertChunks("check_ins", t.check_ins.map((r) => pick(r, COLUMNS.check_ins, userId)), "id");

  return {
    user_settings: t.user_settings.length ? 1 : 0, workouts: workouts.length, sets: sets.length,
    bodyweight: t.bodyweight.length, one_rep_maxes: t.one_rep_maxes.length,
    plans: t.plans.length, plan_changes: t.plan_changes.length, chat_messages: t.chat_messages.length, check_ins: t.check_ins.length,
  };
}
