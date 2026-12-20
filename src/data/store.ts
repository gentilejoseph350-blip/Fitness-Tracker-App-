/* store.ts — the app's data, held IN MEMORY ONLY while the app is open.

   - On login, everything is loaded from Supabase (the only place data lives).
   - Every change updates memory immediately (so the screen shows it) and queues a save to
     the database through SaveQueue, which drives the saving/saved/failed indicator.
   - Nothing is ever written to localStorage / IndexedDB. Close the app and memory is gone;
     reopen and it reloads from the database.
   - Values you type are kept exactly as typed (text). They are checked and converted when
     sent, so a bad value fails visibly instead of being silently changed or dropped. */
import { supabase, friendlyError } from "../lib/supabase";
import { SaveQueue } from "./saveQueue";
import { PLAN_VERSION, P, parseSid, slotForLift, sid, SLOTS, TOTAL_WEEKS, template, weekData,
  type LiftKey, type Slot } from "../lib/programme";
import { LIFT_NAME, LIFT_TYPE, perSetTargets, phaseOfWeek, targetFor, type OneRepMaxes } from "../lib/calc";

// ---------------- types ----------------
export type SetKind = "main" | "accessory" | "test";

export interface Workout {
  id: string; sessionKey: string; performedOn: string; completed: boolean; completedAt: string | null;
  notes: string; conditioningFormat: number | null; inDb: boolean;
}
export interface SetEntry {
  id: string; sessionKey: string; kind: SetKind; exercise: string; segmentIndex: number | null; setIndex: number;
  weight: string; reps: string; done: boolean; inDb: boolean;
}
export interface BodyweightEntry { id: string | null; measuredOn: string; weight: string }
export interface OneRepMaxEntry { id: string; lift: LiftKey; kg: number; source: "manual" | "retest" | "import"; recordedAt: string }
export interface Settings { currentWeek: number; roundingKg: number }

type Phase = "signed-out" | "loading" | "ready" | "error";

export const DEFAULT_1RM: OneRepMaxes = { squat: 150, bench: 120, deadlift: 210, pullup: 45 };
const PAGE = 1000;

// ---------------- state ----------------
const queue = new SaveQueue(undefined, friendlyError);
let phase: Phase = "signed-out";
let loadError: string | null = null;
let loadedAt: number | null = null;
let userId = "";
let email = "";
let settings: Settings = { currentWeek: 1, roundingKg: 2.5 };
let workouts = new Map<string, Workout>();     // by plan session key, e.g. "w3-A"
let sets = new Map<string, SetEntry>();        // by setKey()
let bodyweight = new Map<string, BodyweightEntry>(); // by date "YYYY-MM-DD"
let oneRepMaxes: OneRepMaxEntry[] = [];

let tick = 0;
const listeners = new Set<() => void>();
function emit() { tick++; listeners.forEach((l) => l()); }
queue.subscribe(emit);
export function subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function getTick() { return tick; }
export { queue };

// ---------------- small helpers ----------------
function uuid(): string { return crypto.randomUUID(); }
export function todayDate(): string {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export function setKey(sessionKey: string, kind: SetKind, exercise: string, setIndex: number) {
  return sessionKey + "|" + kind + "|" + exercise + "|" + setIndex;
}
function numText(n: unknown): string { return n == null ? "" : String(Number(n)); }

function parseWeight(text: string, what: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  if (!isFinite(n) || n < 0 || n >= 10000) throw new Error('"' + text + '" isn\'t a valid weight for ' + what + ".");
  return Math.round(n * 100) / 100;
}
function parseReps(text: string, what: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) throw new Error('"' + text + '" isn\'t a whole number of reps for ' + what + ".");
  return Number(t);
}

/** Insert-or-update one row and insist the database hands it back (= confirmed). */
async function upsertOne(table: string, row: Record<string, unknown>, onConflict: string): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.from(table).upsert(row, { onConflict }).select();
  if (error) { const e = new Error(error.message) as Error & { code?: string }; e.code = error.code; throw e; }
  if (!data || data.length !== 1) throw new Error("The database didn't confirm the save.");
  return data[0] as Record<string, unknown>;
}

/** Read every row of a table (in pages, so nothing is cut off past 1000 rows). */
export async function fetchAll(table: string, orderBy: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select("*").order(orderBy, { ascending: true }).range(from, from + PAGE - 1);
    if (error) throw new Error(table + ": " + error.message);
    out.push(...((data || []) as Record<string, unknown>[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

// ---------------- load / sign-in / sign-out ----------------
export function getPhase() { return phase; }
export function getLoadError() { return loadError; }
export function getLoadedAt() { return loadedAt; }
export function getEmail() { return email; }
export function getUserId() { return userId; }

interface Loaded {
  settings: Settings; workouts: Map<string, Workout>; sets: Map<string, SetEntry>;
  bodyweight: Map<string, BodyweightEntry>; oneRepMaxes: OneRepMaxEntry[];
}

async function fetchEverything(): Promise<Loaded> {
  const [st, wo, se, bw, orm] = await Promise.all([
    fetchAll("user_settings", "user_id"),
    fetchAll("workouts", "created_at"),
    fetchAll("sets", "created_at"),
    fetchAll("bodyweight", "measured_on"),
    fetchAll("one_rep_maxes", "recorded_at"),
  ]);
  const s0 = st[0];
  const loadedSettings = s0 ? { currentWeek: Number(s0.current_week) || 1, roundingKg: Number(s0.rounding_kg) || 2.5 } : { currentWeek: 1, roundingKg: 2.5 };
  const wMap = new Map<string, Workout>();
  const idToKey = new Map<string, string>();
  for (const r of wo) {
    if (r.plan_version !== PLAN_VERSION || typeof r.plan_session_key !== "string") continue; // other plans: not shown in Phase 1
    const w: Workout = {
      id: String(r.id), sessionKey: r.plan_session_key, performedOn: String(r.performed_on),
      completed: !!r.completed, completedAt: (r.completed_at as string) || null, notes: String(r.notes || ""),
      conditioningFormat: r.conditioning_format == null ? null : Number(r.conditioning_format), inDb: true,
    };
    wMap.set(w.sessionKey, w); idToKey.set(w.id, w.sessionKey);
  }
  const sMap = new Map<string, SetEntry>();
  for (const r of se) {
    const sk = idToKey.get(String(r.workout_id));
    if (!sk) continue;
    const e: SetEntry = {
      id: String(r.id), sessionKey: sk, kind: r.kind as SetKind, exercise: String(r.exercise),
      segmentIndex: r.segment_index == null ? null : Number(r.segment_index), setIndex: Number(r.set_index),
      weight: numText(r.weight_kg), reps: numText(r.reps), done: !!r.done, inDb: true,
    };
    sMap.set(setKey(sk, e.kind, e.exercise, e.setIndex), e);
  }
  const bMap = new Map<string, BodyweightEntry>();
  for (const r of bw) bMap.set(String(r.measured_on), { id: String(r.id), measuredOn: String(r.measured_on), weight: numText(r.weight_kg) });
  const orms = orm.map((r) => ({ id: String(r.id), lift: r.lift as LiftKey, kg: Number(r.kg), source: r.source as OneRepMaxEntry["source"], recordedAt: String(r.recorded_at) }));
  return { settings: loadedSettings, workouts: wMap, sets: sMap, bodyweight: bMap, oneRepMaxes: orms };
}

function apply(d: Loaded) {
  settings = d.settings; workouts = d.workouts; sets = d.sets; bodyweight = d.bodyweight; oneRepMaxes = d.oneRepMaxes;
  loadedAt = Date.now();
}

export async function load(user: { id: string; email?: string | null }): Promise<void> {
  userId = user.id; email = user.email || "";
  phase = "loading"; loadError = null; emit();
  try {
    apply(await fetchEverything());
    phase = "ready";
  } catch (e) {
    loadError = friendlyError(e); phase = "error";
  }
  emit();
}

/** Quietly reload from the database (e.g. coming back to the app after using the laptop).
    Only when nothing is waiting to be saved — before AND after fetching — so it can never
    replace unsaved typing. If it fails, what's on screen simply stays. */
export async function refreshIfIdle(minAgeMs = 60000): Promise<void> {
  if (phase !== "ready" || queue.unsavedCount() > 0) return;
  if (loadedAt && Date.now() - loadedAt < minAgeMs) return;
  const who = userId;
  try {
    const d = await fetchEverything();
    if (phase === "ready" && userId === who && queue.unsavedCount() === 0) { apply(d); emit(); }
  } catch { /* keep current data */ }
}

export function signedOut() {
  queue.clear();
  phase = "signed-out"; userId = ""; email = ""; loadedAt = null;
  workouts = new Map(); sets = new Map(); bodyweight = new Map(); oneRepMaxes = []; settings = { currentWeek: 1, roundingKg: 2.5 };
  emit();
}

// ---------------- workouts ----------------
export function workout(sessionKey: string): Workout | undefined { return workouts.get(sessionKey); }

function ensureWorkout(sessionKey: string): Workout {
  let w = workouts.get(sessionKey);
  if (!w) {
    w = { id: uuid(), sessionKey, performedOn: todayDate(), completed: false, completedAt: null, notes: "", conditioningFormat: null, inDb: false };
    workouts.set(sessionKey, w);
  }
  return w;
}

function sessionLabel(sessionKey: string): string {
  const p = parseSid(sessionKey);
  if (!p) return sessionKey;
  const tpl = template(weekData(p.week).phase, p.slot);
  return "Week " + p.week + " · " + p.slot + " " + tpl.name;
}

/** Write the workout row as it is in memory now. If the same session was created on
    another device in the meantime, adopt that row's id instead of failing forever. */
async function pushWorkout(sessionKey: string): Promise<void> {
  const w = workouts.get(sessionKey);
  if (!w) return;
  const row = () => ({
    id: w.id, user_id: userId, plan_version: PLAN_VERSION, plan_session_key: w.sessionKey, performed_on: w.performedOn,
    completed: w.completed, completed_at: w.completedAt, notes: w.notes, conditioning_format: w.conditioningFormat,
  });
  try {
    await upsertOne("workouts", row(), "id");
  } catch (e) {
    if ((e as { code?: string }).code !== "23505") throw e;
    const { data, error } = await supabase.from("workouts").select("id")
      .eq("plan_version", PLAN_VERSION).eq("plan_session_key", sessionKey).limit(1);
    if (error || !data || !data[0]) throw e;
    w.id = String(data[0].id);
    await upsertOne("workouts", row(), "id");
  }
  w.inDb = true;
}

async function ensureWorkoutInDb(sessionKey: string) {
  const w = workouts.get(sessionKey);
  if (w && !w.inDb) await pushWorkout(sessionKey);
}

function saveWorkout(sessionKey: string, delayMs = 0) {
  queue.save("workout:" + sessionKey, sessionLabel(sessionKey), () => pushWorkout(sessionKey), delayMs);
  emit();
}

export function setNotes(sessionKey: string, notes: string) {
  ensureWorkout(sessionKey).notes = notes;
  saveWorkout(sessionKey, 800);
}
export function setConditioningFormat(sessionKey: string, fmt: number) {
  ensureWorkout(sessionKey).conditioningFormat = fmt;
  saveWorkout(sessionKey);
}

/** Tick a session done / not done. Completing pre-fills any blank main-lift weights with
    the target (as the old app did) so history and charts have numbers. */
export function setDone(sessionKey: string, done: boolean) {
  const w = ensureWorkout(sessionKey);
  if (done) {
    const p = parseSid(sessionKey);
    if (p) {
      const tpl = template(weekData(p.week).phase, p.slot);
      if (tpl.mainLift) {
        const t = targetFor(p.week, tpl.mainLift, currentOneRepMaxes(), settings.roundingKg);
        if (t && !t.isTest) {
          for (const r of perSetTargets(t).rows) {
            if (r.kg == null) continue;
            for (let i = r.start; i < r.start + r.count; i++) {
              const e = mainSet(sessionKey, tpl.mainLift, i);
              if (!e || e.weight === "") setMainSetWeight(sessionKey, tpl.mainLift, r.segIndex, i, String(r.kg));
            }
          }
        }
      }
    }
    w.completedAt = new Date().toISOString();
    w.performedOn = todayDate();
  } else {
    w.completedAt = null;
  }
  w.completed = done;
  saveWorkout(sessionKey);
}

// ---------------- sets ----------------
function ensureSet(sessionKey: string, kind: SetKind, exercise: string, setIndex: number, segmentIndex: number | null): SetEntry {
  const k = setKey(sessionKey, kind, exercise, setIndex);
  let e = sets.get(k);
  if (!e) {
    ensureWorkout(sessionKey);
    e = { id: uuid(), sessionKey, kind, exercise, segmentIndex, setIndex, weight: "", reps: "", done: false, inDb: false };
    sets.set(k, e);
  }
  return e;
}

async function pushSet(k: string): Promise<void> {
  const e = sets.get(k);
  if (!e) return;
  const what = e.exercise + (e.kind === "accessory" ? "" : " set " + (e.setIndex + 1));
  const weight_kg = parseWeight(e.weight, what);   // validation first: bad input fails visibly
  const reps = parseReps(e.reps, what);
  await ensureWorkoutInDb(e.sessionKey);
  const w = workouts.get(e.sessionKey);
  if (!w) throw new Error("Workout missing for " + e.sessionKey);
  const row = () => ({
    id: e.id, user_id: userId, workout_id: w.id, kind: e.kind, exercise: e.exercise,
    segment_index: e.segmentIndex, set_index: e.setIndex, weight_kg, reps, done: e.done,
  });
  try {
    await upsertOne("sets", row(), "id");
  } catch (err) {
    if ((err as { code?: string }).code !== "23505") throw err;
    const { data, error } = await supabase.from("sets").select("id").eq("workout_id", w.id)
      .eq("kind", e.kind).eq("exercise", e.exercise).eq("set_index", e.setIndex).limit(1);
    if (error || !data || !data[0]) throw err;
    e.id = String(data[0].id);
    await upsertOne("sets", row(), "id");
  }
  e.inDb = true;
}

function saveSet(e: SetEntry, delayMs = 0) {
  const k = setKey(e.sessionKey, e.kind, e.exercise, e.setIndex);
  const label = sessionLabel(e.sessionKey) + " — " + e.exercise + (e.kind === "accessory" ? "" : " set " + (e.setIndex + 1));
  queue.save("set:" + k, label, () => pushSet(k), delayMs);
  emit();
}
export function setSaveKey(sessionKey: string, kind: SetKind, exercise: string, setIndex: number) {
  return "set:" + setKey(sessionKey, kind, exercise, setIndex);
}

const TYPE_DELAY = 700;

export function mainSet(sessionKey: string, lift: LiftKey, setIndex: number): SetEntry | undefined {
  return sets.get(setKey(sessionKey, "main", LIFT_NAME[lift], setIndex));
}
/** One weight box covers every set of a prescription line, so it updates each of them. */
export function setSegmentWeight(sessionKey: string, lift: LiftKey, segIndex: number, start: number, count: number, text: string) {
  for (let i = start; i < start + count; i++) setMainSetWeight(sessionKey, lift, segIndex, i, text, TYPE_DELAY);
}
function setMainSetWeight(sessionKey: string, lift: LiftKey, segIndex: number, setIndex: number, text: string, delayMs = 0) {
  const e = ensureSet(sessionKey, "main", LIFT_NAME[lift], setIndex, segIndex);
  e.weight = text;
  saveSet(e, delayMs);
}
export function setMainSetReps(sessionKey: string, lift: LiftKey, segIndex: number, setIndex: number, text: string) {
  const e = ensureSet(sessionKey, "main", LIFT_NAME[lift], setIndex, segIndex);
  e.reps = text;
  saveSet(e, TYPE_DELAY);
}
export function segmentWeightText(sessionKey: string, lift: LiftKey, start: number, count: number): string {
  for (let i = start; i < start + count; i++) { const e = mainSet(sessionKey, lift, i); if (e && e.weight !== "") return e.weight; }
  return "";
}

export function accessory(sessionKey: string, name: string): SetEntry | undefined {
  return sets.get(setKey(sessionKey, "accessory", name, 0));
}
export function setAccessoryWeight(sessionKey: string, name: string, text: string) {
  const e = ensureSet(sessionKey, "accessory", name, 0, null);
  e.weight = text;
  saveSet(e, TYPE_DELAY);
}
export function toggleAccessory(sessionKey: string, name: string) {
  const e = ensureSet(sessionKey, "accessory", name, 0, null);
  e.done = !e.done;
  saveSet(e);
}

export function testSet(sessionKey: string, lift: LiftKey): SetEntry | undefined {
  return sets.get(setKey(sessionKey, "test", LIFT_NAME[lift], 0));
}
export function setTestValue(sessionKey: string, lift: LiftKey, field: "weight" | "reps", text: string) {
  const e = ensureSet(sessionKey, "test", LIFT_NAME[lift], 0, null);
  e[field] = text;
  saveSet(e, TYPE_DELAY);
}

// ---------------- settings ----------------
export function getSettings(): Settings { return settings; }
function saveSettings(delayMs = 0) {
  queue.save("settings", "Settings (week / rounding)", async () => {
    await upsertOne("user_settings", { user_id: userId, current_week: settings.currentWeek, rounding_kg: settings.roundingKg }, "user_id");
  }, delayMs);
  emit();
}
export function setCurrentWeek(w: number) {
  settings.currentWeek = Math.max(1, Math.min(TOTAL_WEEKS, Math.round(w) || 1));
  saveSettings(400);
}
export function setRounding(step: number) { settings.roundingKg = step; saveSettings(); }

// ---------------- 1RMs ----------------
export function oneRepMaxHistory(): OneRepMaxEntry[] { return oneRepMaxes; }
export function hasRealOneRepMaxes(): boolean { return oneRepMaxes.length > 0; }
export function currentOneRepMaxes(): OneRepMaxes {
  const out: OneRepMaxes = { ...DEFAULT_1RM };
  const latest: Partial<Record<LiftKey, string>> = {};
  for (const r of oneRepMaxes) {
    if (!(r.lift in out)) continue;
    if (!latest[r.lift] || r.recordedAt >= (latest[r.lift] as string)) { latest[r.lift] = r.recordedAt; out[r.lift] = r.kg; }
  }
  return out;
}
export function saveOneRepMax(lift: LiftKey, kg: number, source: "manual" | "retest") {
  if (!isFinite(kg) || kg < 0) return;
  if (currentOneRepMaxes()[lift] === kg && hasRealOneRepMaxes()) return;
  const entry: OneRepMaxEntry = { id: uuid(), lift, kg, source, recordedAt: new Date().toISOString() };
  oneRepMaxes = oneRepMaxes.concat(entry);
  queue.save("1rm:" + entry.id, LIFT_NAME[lift] + " 1RM " + kg + " kg", async () => {
    await upsertOne("one_rep_maxes", { id: entry.id, user_id: userId, lift, kg, source, recorded_at: entry.recordedAt }, "id");
  });
  emit();
}

// ---------------- bodyweight ----------------
export function bodyweightEntries(): BodyweightEntry[] {
  return Array.from(bodyweight.values()).sort((a, b) => (a.measuredOn < b.measuredOn ? 1 : -1));
}
export function bodyweightSaveKey(date: string) { return "bw:" + date; }
export function logBodyweight(date: string, text: string) {
  let e = bodyweight.get(date);
  if (!e) { e = { id: null, measuredOn: date, weight: text }; bodyweight.set(date, e); }
  e.weight = text;
  const entry = e;
  queue.save(bodyweightSaveKey(date), "Bodyweight " + date, async () => {
    const kg = parseWeight(entry.weight, "bodyweight");
    if (kg == null || kg <= 0 || kg >= 500) throw new Error("Enter your bodyweight in kg.");
    const saved = await upsertOne("bodyweight", { user_id: userId, measured_on: entry.measuredOn, weight_kg: kg }, "user_id,measured_on");
    entry.id = String(saved.id);
  });
  emit();
}

// ---------------- derived views (ported from the old store.js) ----------------
export function mainWeight(sessionKey: string): number | null {
  let best: number | null = null;
  for (const e of sets.values()) {
    if (e.sessionKey !== sessionKey || e.kind !== "main" || e.weight === "") continue;
    const n = Number(e.weight);
    if (isFinite(n) && (best == null || n > best)) best = n;
  }
  return best;
}
export function repsSummary(sessionKey: string): string | null {
  const arr = Array.from(sets.values()).filter((e) => e.sessionKey === sessionKey && e.kind === "main" && e.reps !== "")
    .sort((a, b) => a.setIndex - b.setIndex).map((e) => e.reps);
  return arr.length ? arr.join(",") : null;
}

export function progress() {
  let total = 0, done = 0;
  const byPhase: Record<number, { done: number; total: number }> = {};
  P.phases.forEach((ph) => { byPhase[ph.id] = { done: 0, total: ph.sessions }; });
  for (let w = 1; w <= TOTAL_WEEKS; w++) {
    const ph = phaseOfWeek(w).id;
    for (const slot of SLOTS) {
      total++;
      const l = workouts.get(sid(w, slot));
      if (l && l.completed) { done++; byPhase[ph].done++; }
    }
  }
  return { done, total, byPhase };
}
export function weekDoneCount(week: number): number {
  return SLOTS.filter((slot) => workouts.get(sid(week, slot))?.completed).length;
}
export function completedByWeek(): { week: number; items: { id: string; slot: Slot; w: Workout }[] }[] {
  const groups: Record<number, { id: string; slot: Slot; w: Workout }[]> = {};
  for (const w of workouts.values()) {
    if (!w.completed) continue;
    const p = parseSid(w.sessionKey);
    if (!p) continue;
    (groups[p.week] = groups[p.week] || []).push({ id: w.sessionKey, slot: p.slot, w });
  }
  return Object.keys(groups).map(Number).sort((a, b) => b - a).map((week) => ({
    week, items: groups[week].sort((a, b) => (a.slot < b.slot ? -1 : 1)),
  }));
}
export function liftSeries(liftKey: LiftKey) {
  const pts: { week: number; kg: number; reps: string | null; date: string | null }[] = [];
  const slot = slotForLift(liftKey);
  for (let w = 1; w <= TOTAL_WEEKS; w++) {
    const k = sid(w, slot);
    const l = workouts.get(k);
    if (!l || !l.completed) continue;
    const kg = mainWeight(k);
    if (kg != null) pts.push({ week: w, kg, reps: repsSummary(k), date: l.completedAt });
  }
  return pts;
}

/** Compact markdown for pasting into a Claude chat (unchanged idea from the old app). */
export function exportSummary(): string {
  const p = progress();
  const orm = currentOneRepMaxes();
  const L: string[] = [];
  L.push("# Training Ledger — progress summary");
  L.push("_" + todayDate() + "_", "");
  L.push("**Overall:** " + p.done + "/" + p.total + " sessions (" + (p.total ? Math.round(p.done / p.total * 100) : 0) + "%)");
  P.phases.forEach((ph) => { const d = p.byPhase[ph.id]; L.push("- " + ph.name + " — " + ph.subtitle + ": " + d.done + "/" + d.total); });
  L.push("", "## Current 1RMs");
  P.meta.lifts.forEach((l) => L.push("- " + l.name + ": " + orm[l.key] + " kg"));
  L.push("", "## Main-lift progression (top logged weight per week)");
  (["squat", "bench", "deadlift", "pullup"] as LiftKey[]).forEach((key) => {
    const s = liftSeries(key);
    const pre = LIFT_TYPE[key] === "addedload" ? "+" : "";
    if (!s.length) { L.push("- " + LIFT_NAME[key] + ": no data yet"); return; }
    L.push("- " + LIFT_NAME[key] + ": " + s.map((pt) => "wk" + pt.week + " " + pre + pt.kg + "kg" + (pt.reps ? "×" + pt.reps : "")).join(", "));
  });
  const bw = bodyweightEntries().slice(0, 10);
  if (bw.length) { L.push("", "## Recent bodyweight"); bw.forEach((b) => L.push("- " + b.measuredOn + ": " + b.weight + " kg")); }
  L.push("", "## Most recent sessions");
  completedByWeek().slice(0, 5).forEach((g) => {
    L.push("### Week " + g.week);
    g.items.forEach((it) => {
      const tpl = template(phaseOfWeek(g.week).id, it.slot);
      const name = tpl.mainLift ? LIFT_NAME[tpl.mainLift] : tpl.name;
      let detail = "conditioning";
      if (tpl.mainLift) {
        const w = mainWeight(it.id), pre = LIFT_TYPE[tpl.mainLift] === "addedload" ? "+" : "";
        const reps = repsSummary(it.id);
        detail = (w != null ? pre + w + "kg" : "") + (reps ? " (" + reps + ")" : "");
      }
      L.push("- " + it.slot + " " + name + (detail ? " " + detail : "") + (it.w.notes ? ' — "' + it.w.notes + '"' : ""));
    });
  });
  return L.join("\n");
}
