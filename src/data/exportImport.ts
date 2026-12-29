/* Export / import of ALL your data.

   Export reads straight from the database (not from what's in memory), so the file is
   proof of what the database actually holds. With progress photos it's a .zip: data.json,
   and a photos folder with the pictures. Without any, it's just the .json.
   Import restores a file made by this export. It adds or overwrites rows; it never
   deletes anything. Backups from the OLD (pre-database) app are a different format and
   are refused with a clear message rather than half-imported. */
import { getUserId, needsStage1, needsStage2, needsUpdate, toChange } from "./store";
import { fetchAll, fetchIfThere, upsertMany } from "./db";
import { download, listFiles, photoPath, upload } from "./files";
import { todayDate } from "../lib/dates";
import { numbered, planAt, planProblem, type Plan } from "../lib/plan";
import { readZip, writeZip } from "../lib/zip";

/* Format 3 added the plan, its changes and the chat; format 4 added check-in results, set
   notes and settings; format 5 added food, saved meals, photos and Garmin. Older files still
   import: the tables they don't have are simply treated as empty. */
export const EXPORT_FORMAT = 5;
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
  { name: "foods", order: "created_at" },
  { name: "food_entries", order: "eaten_on" },
  { name: "saved_meals", order: "created_at" },
  { name: "progress_photos", order: "taken_on" },
  { name: "garmin_days", order: "day" },
  { name: "garmin_activities", order: "day" },
] as const;
/** Tables that came later, and the export format each first appeared in. */
const ADDED_IN: Record<string, number> = { plans: 3, plan_changes: 3, chat_messages: 3, check_ins: 4, foods: 5, food_entries: 5, saved_meals: 5, progress_photos: 5, garmin_days: 5, garmin_activities: 5 };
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

const WORDS: [TableName, string, string][] = [
  ["workouts", "session", "sessions"], ["sets", "set", "sets"], ["bodyweight", "weigh-in", "weigh-ins"], ["food_entries", "food entry", "food entries"], ["check_ins", "check-in result", "check-in results"],
  ["progress_photos", "photo", "photos"], ["foods", "saved food", "saved foods"], ["saved_meals", "saved meal", "saved meals"], ["plan_changes", "plan change", "plan changes"], ["chat_messages", "coach message", "coach messages"], ["garmin_days", "Garmin day", "Garmin days"],
];
/** What's in a file, in words: "14 sessions, 120 sets and 3 weigh-ins". */
export function tally(n: Record<string, number>): string {
  const parts = WORDS.filter(([k]) => n[k]).map(([k, one, many]) => n[k].toLocaleString("en-GB") + " " + (n[k] === 1 ? one : many));
  return parts.length < 2 ? parts[0] || "nothing logged yet" : parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1];
}

/** Fetch the pictures and put everything in one file. `lost` = pictures that wouldn't open. */
export async function packExport(data: ExportFile, progress: (words: string) => void): Promise<{ file: File; lost: number }> {
  const name = "fat2fit-export-" + new Date().toISOString().slice(0, 10), json = JSON.stringify(data, null, 2), photos = data.tables.progress_photos;
  if (!photos.length) return { file: new File([json], name + ".json", { type: "application/json" }), lost: 0 };
  const files = [{ name: "data.json", data: new Blob([json], { type: "application/json" }) }];
  let lost = 0;
  for (const [i, p] of photos.entries()) {
    progress("Fetching photo " + (i + 1) + " of " + photos.length + "…");
    try { files.push({ name: "photos/" + p.taken_on + "_" + p.pose + "_" + p.id + ".jpg", data: await download(String(p.path)) }); }
    catch (e) { if (navigator.onLine === false) throw e; lost++; }
  }
  return { file: new File([await writeZip(files)], name + ".zip", { type: "application/zip" }), lost };
}

/** Hand the file to the user. On iPhone the share sheet ("Save to Files") is the reliable
    route from a home-screen app; elsewhere a normal download. Must be called from a tap.
    A picture goes without a title, because some apps post that instead of the picture. If the
    phone won't open the sheet, a picture isn't downloaded either: it's on screen to be saved. */
export async function deliverFile(file: File, isPicture = false): Promise<"shared" | "downloaded" | "cancelled" | "refused"> {
  const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if ((isApple || (isPicture && navigator.maxTouchPoints > 0)) && nav.canShare && nav.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], ...(isPicture ? {} : { title: file.name }) }); return "shared"; }
    catch (e) { if ((e as Error).name === "AbortError") return "cancelled"; if (isPicture) return "refused"; /* otherwise fall through to download */ }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 20000);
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
  foods: ["id", "name", "brand", "barcode", "ref", "per_amount", "per_unit", "kcal", "protein_g", "carbs_g", "fat_g", "serving_name", "serving_amount", "created_at"],
  food_entries: ["id", "eaten_on", "meal", "name", "brand", "amount", "unit", "kcal", "protein_g", "carbs_g", "fat_g", "estimated", "source", "ref", "note", "created_at"],
  saved_meals: ["id", "name", "items", "created_at"],
  progress_photos: ["id", "taken_on", "pose", "path", "width", "height", "bytes", "note", "created_at"],
  garmin_days: ["day", "data", "created_at"],
  garmin_activities: ["garmin_id", "day", "data", "workout_id", "link_by", "created_at"],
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

/** The pictures in an export, by photo id. Read from the file only when each is needed. */
export type Pictures = Map<string, () => Promise<Blob>>;
/** Open an export, zipped or not. */
export async function openImport(file: Blob): Promise<{ data: ExportFile; pictures: Pictures }> {
  const pictures: Pictures = new Map();
  if ((await file.slice(0, 2).text()) !== "PK") return { data: parseImport(await file.text()), pictures };
  const entries = await readZip(file), data = entries.find((e) => /(^|\/)data\.json$/.test(e.name));
  if (!data) throw new Error("That zip isn't an export from this app. A MyFitnessPal file goes in under Food instead.");
  for (const e of entries) { const id = /(?:^|\/)photos\/.*_([0-9a-f-]{36})\.jpg$/.exec(e.name)?.[1]; if (id) pictures.set(id, e.blob); }
  return { data: parseImport(await data.text()), pictures };
}

/** The plan that was in use when an export was made, as it stood then. */
export function planInExport(file: ExportFile): Plan | null {
  const row = [...(file.tables.plans || [])].sort((a, b) => (String(a.activated_at) < String(b.activated_at) ? 1 : -1))[0], plan = row?.doc ? numbered({ ...(row.doc as Plan), id: String(row.id) }) : null;
  if (!plan || planProblem(plan)) return null;
  return planAt(plan, (file.tables.plan_changes || []).map(toChange).filter((c) => c.kind !== "adjust_session"), todayDate());
}

async function upsertChunks(table: TableName, rows: Row[], onConflict: string) {
  try { await upsertMany(table, rows, onConflict); } catch (e) { throw new Error(table + ": " + (e as Error).message); }
}

/** Write an export file's rows into the database. Rows that already exist (same
    session / same set / same day) are matched and overwritten, not duplicated. */
export async function runImport(file: ExportFile, pictures: Pictures = new Map(), progress: (words: string) => void = () => {}): Promise<{ counts: Record<TableName, number>; noPicture: number }> {
  const userId = getUserId();
  if (!userId) throw new Error("Not signed in.");
  const t = file.tables;
  if ((needsUpdate() && file.format > 2) || (needsStage1() && file.format > 3) || (needsStage2() && file.format > 4)) throw new Error("Run the database update first (see the Today screen), then import this file.");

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
  await upsertChunks("foods", t.foods.map((r) => pick(r, COLUMNS.foods, userId)), "id");
  await upsertChunks("food_entries", t.food_entries.map((r) => pick(r, COLUMNS.food_entries, userId)), "id");
  await upsertChunks("saved_meals", t.saved_meals.map((r) => pick(r, COLUMNS.saved_meals, userId)), "id");
  await upsertChunks("garmin_days", t.garmin_days.map((r) => pick(r, COLUMNS.garmin_days, userId)), "user_id,day");
  await upsertChunks("garmin_activities", t.garmin_activities.map((r) => ({ ...pick(r, COLUMNS.garmin_activities, userId), workout_id: workoutIdMap.get(String(r.workout_id)) || null })), "user_id,garmin_id");

  // A photo is only listed once its picture is really in the private folder.
  let noPicture = 0;
  const photos: Row[] = [], there = t.progress_photos.length ? new Set((await listFiles(userId)).map((f) => f.path)) : new Set<string>();
  for (const [i, r] of t.progress_photos.entries()) {
    const path = photoPath(userId, String(r.id)), picture = pictures.get(String(r.id)), at = [String(r.path), path].find((p) => there.has(p));
    if (picture && !at) { progress("Sending photo " + (i + 1) + " of " + t.progress_photos.length + "…"); await upload(path, await picture()); }
    if (picture || at) photos.push({ ...pick(r, COLUMNS.progress_photos, userId), path: at || path }); else noPicture++;
  }
  await upsertChunks("progress_photos", photos, "id");

  const counts = {
    user_settings: t.user_settings.length ? 1 : 0, workouts: workouts.length, sets: sets.length,
    bodyweight: t.bodyweight.length, one_rep_maxes: t.one_rep_maxes.length,
    plans: t.plans.length, plan_changes: t.plan_changes.length, chat_messages: t.chat_messages.length, check_ins: t.check_ins.length,
    foods: t.foods.length, food_entries: t.food_entries.length, saved_meals: t.saved_meals.length, progress_photos: photos.length,
    garmin_days: t.garmin_days.length, garmin_activities: t.garmin_activities.length,
  };
  return { counts, noPicture };
}
