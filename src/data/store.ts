/* store.ts — the app's data, held IN MEMORY ONLY while the app is open.

   - On login, everything is loaded from Supabase (the only place data lives).
   - Every change updates memory immediately (so the screen shows it) and queues a save to
     the database through SaveQueue, which drives the saving/saved/failed indicator.
   - Nothing is ever written to localStorage / IndexedDB. Close the app and memory is gone;
     reopen and it reloads from the database.
   - Values you type are kept exactly as typed (text). They are checked and converted when
     sent, so a bad value fails visibly instead of being silently changed or dropped.
   - Each workout keeps its own copy of what was planned that day (its snapshot), so
     changing the plan can never change a past session. */
import { supabase, friendlyError } from "../lib/supabase";
import { SaveQueue } from "./saveQueue";
import { dayDate, todayDate } from "../lib/dates";
import { LEGACY_VERSION, legacyName } from "../lib/programme";
import { changeProblem, describeChange, planAt, snapshotOf, type ChangeBody, type Plan, type PlanChange, type PlanItem, type SessionType, type Snapshot } from "../lib/plan";
import { nextTarget, suggest, type Done, type Effort, type LoggedSet, type NextTarget, type Suggestion, type WeighIn } from "../lib/training";
import type { ChatAction } from "../lib/coach";

// ---------------- types ----------------
export interface Workout {
  key: string;                      // this app's name for it: planVersion|sessionKey (never changes)
  id: string; planVersion: string; sessionKey: string | null;
  date: string; completed: boolean; completedAt: string | null; notes: string;
  title: string; type: SessionType; snapshot: Snapshot | null; minutes: string; effort: Effort | null;
  conditioningFormat: number | null; legacy: boolean; inDb: boolean;
}
export interface SetEntry {
  id: string; workoutKey: string; kind: string; exercise: string; segmentIndex: number | null; index: number;
  weight: string; amount: string;   // amount = reps, seconds or metres, depending on the exercise
  done: boolean; effort: Effort | null; inDb: boolean;
}
export interface BodyweightEntry { id: string | null; measuredOn: string; weight: string }
export type Lift = "squat" | "bench" | "deadlift" | "pullup";
export const LIFTS: { key: Lift; name: string }[] = [
  { key: "squat", name: "Squat" }, { key: "bench", name: "Bench press" }, { key: "deadlift", name: "Deadlift" }, { key: "pullup", name: "Pull-up (added kg)" },
];
export interface OneRepMaxEntry { id: string; lift: Lift; kg: number; source: string; recordedAt: string }
export interface ChatMessage { id: string; role: "user" | "assistant"; text: string; actions: ChatAction[]; createdAt: string }

type Phase = "signed-out" | "loading" | "ready" | "error";
type Row = Record<string, unknown>;
const PAGE = 1000;

// ---------------- state ----------------
const queue = new SaveQueue(undefined, friendlyError);
let phase: Phase = "signed-out";
let loadError: string | null = null;
let loadedAt: number | null = null;
let userId = "";
let email = "";

interface Loaded {
  needsUpdate: boolean;             // the FAT2FIT database update hasn't been run yet
  coachNotes: string; plan: Plan | null; changes: PlanChange[]; chat: ChatMessage[];
  workouts: Map<string, Workout>; sets: Map<string, SetEntry>;
  bodyweight: Map<string, BodyweightEntry>; oneRepMaxes: OneRepMaxEntry[];
}
const empty = (): Loaded => ({ needsUpdate: false, coachNotes: "", plan: null, changes: [], chat: [], workouts: new Map(), sets: new Map(), bodyweight: new Map(), oneRepMaxes: [] });
let s: Loaded = empty();

let tick = 0;
const listeners = new Set<() => void>();
function emit() { tick++; listeners.forEach((l) => l()); }
queue.subscribe(emit);
export function subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function getTick() { return tick; }
export { queue };

// ---------------- small helpers ----------------
function uuid(): string { return crypto.randomUUID(); }
function numText(n: unknown): string { return n == null ? "" : String(Number(n)); }
const setKey = (workoutKey: string, kind: string, exercise: string, index: number) => workoutKey + "|" + kind + "|" + exercise + "|" + index;

export function parseWeight(text: string, what: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  if (!isFinite(n) || n < 0 || n >= 10000) throw new Error('"' + text + '" isn\'t a valid weight for ' + what + ".");
  return Math.round(n * 100) / 100;
}
function parseWhole(text: string, unit: string, what: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d{1,6}$/.test(t)) throw new Error('"' + text + '" isn\'t a whole number of ' + unit + " for " + what + ".");
  return Number(t);
}

type DbError = Error & { code?: string };
function dbError(e: { message: string; code?: string }): DbError { const x = new Error(e.message) as DbError; x.code = e.code; return x; }
/** The table or column doesn't exist = the database update hasn't been run. */
function isMissing(e: unknown): boolean { return ["PGRST205", "PGRST204", "42P01", "42703"].includes((e as DbError)?.code || ""); }

/** Insert-or-update one row and insist the database hands it back (= confirmed). */
async function upsertOne(table: string, row: Row, onConflict: string): Promise<Row> {
  const { data, error } = await supabase.from(table).upsert(row, { onConflict }).select();
  if (error) throw dbError(error);
  if (!data || data.length !== 1) throw new Error("The database didn't confirm the save.");
  return data[0] as Row;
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

// ---------------- load / sign-in / sign-out ----------------
export function getPhase() { return phase; }
export function getLoadError() { return loadError; }
export function getLoadedAt() { return loadedAt; }
export function getEmail() { return email; }
export function getUserId() { return userId; }
export function needsUpdate() { return s.needsUpdate; }

async function fetchEverything(): Promise<Loaded> {
  const [st, wo, se, bw, orm, pl, ch, msgs] = await Promise.all([
    fetchAll("user_settings", "user_id"), fetchAll("workouts", "created_at"), fetchAll("sets", "created_at"),
    fetchAll("bodyweight", "measured_on"), fetchAll("one_rep_maxes", "recorded_at"),
    fetchIfThere("plans", "activated_at"), fetchIfThere("plan_changes", "created_at"), fetchIfThere("chat_messages", "created_at"),
  ]);
  const out = empty();
  out.needsUpdate = !pl || !ch || !msgs;
  out.coachNotes = String(st[0]?.coach_notes || "");

  const newest = (pl || []).reduce<Row | null>((m, r) => (!m || String(r.activated_at) > String(m.activated_at) ? r : m), null);
  out.plan = newest ? { ...(newest.doc as Plan), id: String(newest.id) } : null;
  out.changes = (ch || []).map((r) => ({
    id: String(r.id), planId: String(r.plan_id), kind: r.kind, payload: r.payload, from: String(r.effective_from),
    to: (r.effective_to as string) || null, summary: String(r.summary || ""), source: r.source, undoneAt: (r.undone_at as string) || null, createdAt: String(r.created_at),
  }) as PlanChange);
  out.chat = (msgs || []).map((r) => ({ id: String(r.id), role: r.role as ChatMessage["role"], text: String(r.content || ""), actions: (r.actions as ChatAction[]) || [], createdAt: String(r.created_at) }));

  const byId = new Map<string, Workout>();
  for (const r of wo) {
    const version = String(r.plan_version), sk = (r.plan_session_key as string) || null;
    const snap = (r.plan_snapshot as Snapshot) || null, legacy = version === LEGACY_VERSION;
    const w: Workout = {
      key: sk ? version + "|" + sk : "id|" + r.id, id: String(r.id), planVersion: version, sessionKey: sk, date: String(r.performed_on),
      completed: !!r.completed, completedAt: (r.completed_at as string) || null, notes: String(r.notes || ""),
      title: String(r.title || snap?.name || (legacy ? legacyName(sk) : "Session")), type: (r.session_type as SessionType) || snap?.type || "weights",
      snapshot: snap, minutes: numText(r.minutes), effort: (r.effort as Effort) || null,
      conditioningFormat: r.conditioning_format == null ? null : Number(r.conditioning_format), legacy, inDb: true,
    };
    out.workouts.set(w.key, w); byId.set(w.id, w);
  }
  for (const r of se) {
    const w = byId.get(String(r.workout_id));
    if (!w) continue;
    const e: SetEntry = {
      id: String(r.id), workoutKey: w.key, kind: String(r.kind), exercise: String(r.exercise),
      segmentIndex: r.segment_index == null ? null : Number(r.segment_index), index: Number(r.set_index), weight: numText(r.weight_kg),
      amount: numText(r.reps ?? r.seconds ?? r.distance_m), done: !!r.done, effort: (r.effort as Effort) || null, inDb: true,
    };
    out.sets.set(setKey(w.key, e.kind, e.exercise, e.index), e);
  }
  for (const r of bw) out.bodyweight.set(String(r.measured_on), { id: String(r.id), measuredOn: String(r.measured_on), weight: numText(r.weight_kg) });
  out.oneRepMaxes = orm.map((r) => ({ id: String(r.id), lift: r.lift as Lift, kg: Number(r.kg), source: String(r.source), recordedAt: String(r.recorded_at) }));
  return out;
}

export async function load(user: { id: string; email?: string | null }): Promise<void> {
  userId = user.id; email = user.email || "";
  phase = "loading"; loadError = null; emit();
  try {
    s = await fetchEverything(); loadedAt = Date.now();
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
  const who = userId, before = tick;
  try {
    const d = await fetchEverything();
    // `tick` moves on every change, so anything typed (even if already saved) while this
    // was loading means the fetched copy may be older than the screen: keep the screen.
    if (phase === "ready" && userId === who && tick === before) { s = d; loadedAt = Date.now(); emit(); }
  } catch { /* keep current data */ }
}

export function signedOut() {
  queue.clear();
  phase = "signed-out"; userId = ""; email = ""; loadedAt = null; s = empty();
  emit();
}

// ---------------- the plan ----------------
export function basePlan(): Plan | null { return s.plan; }
export function planOn(date: string): Plan | null { return s.plan && planAt(s.plan, s.changes, date); }
/** Newest first, this plan only. */
export function planChanges(): PlanChange[] {
  const id = s.plan?.id;
  return s.changes.filter((c) => c.planId === id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
const planVersion = () => "plan:" + s.plan?.id;

export function loadPlan(p: Plan) {
  const activated = new Date().toISOString();
  s.plan = p;
  queue.save("plan:" + p.id, "Training plan “" + p.name + "”", async () => {
    await upsertOne("plans", { id: p.id, user_id: userId, name: p.name, starts_on: p.startsOn, ends_on: p.endsOn, doc: p, activated_at: activated }, "id");
  });
  emit();
}

function saveChange(c: PlanChange) {
  queue.save("change:" + c.id, "Plan change — " + c.summary, async () => {
    await upsertOne("plan_changes", {
      id: c.id, user_id: userId, plan_id: c.planId, kind: c.kind, payload: c.payload, effective_from: c.from, effective_to: c.to,
      summary: c.summary, source: c.source, undone_at: c.undoneAt, created_at: c.createdAt,
    }, "id");
  });
}

/** Why this change can't be made, or null. Changes only ever apply from today onwards. */
export function changeBlocked(body: ChangeBody, from: string): string | null {
  const p = planOn(from);
  if (!p || !s.plan) return "Load your training plan first.";
  if (from < todayDate()) return "Plan changes start today at the earliest. Past days stay as they were.";
  if (from > s.plan.endsOn) return "That's after your plan ends.";
  return changeProblem(p, body);
}
export function changePlan(body: ChangeBody, from: string, to: string | null, source: "app" | "chat" = "app") {
  const no = changeBlocked(body, from);
  if (no) throw new Error(no);
  const c = { ...body, id: uuid(), planId: s.plan!.id, from, to, summary: describeChange(planOn(from)!, body), source, undoneAt: null, createdAt: new Date().toISOString() } as PlanChange;
  s.changes = s.changes.concat(c);
  saveChange(c); refreshOpenWorkouts(); emit();
}
export function undoChange(id: string) {
  const c = s.changes.find((x) => x.id === id);
  if (!c || c.undoneAt) return;
  c.undoneAt = new Date().toISOString();
  saveChange(c); refreshOpenWorkouts(); emit();
}

/** Today's unfinished sessions pick up a plan change. Anything finished, or from an earlier
    day, is left alone. An exercise you've already logged sets for always stays. */
function refreshOpenWorkouts() {
  const today = todayDate();
  for (const w of s.workouts.values()) {
    if (w.completed || w.legacy || w.date < today || w.planVersion !== planVersion() || !w.snapshot) continue;
    const plan = planOn(w.date), fresh = plan && snapshotOf(plan, w.snapshot.key, w.date);
    if (!fresh) continue;
    const kept = w.snapshot.items.filter((i) => !fresh.items.some((f) => f.name === i.name) && setsOf(w.key, i.name).length > 0);
    // Keep ids unique: a logged exercise that was swapped out sits next to its replacement.
    w.snapshot = { ...fresh, items: [...kept.map((i) => ({ ...i, id: i.id.startsWith("kept-") ? i.id : "kept-" + i.id })), ...fresh.items] };
    saveWorkout(w);
  }
}

// ---------------- workouts ----------------
export function workout(key: string): Workout | undefined { return s.workouts.get(key); }
export function workoutsNewestFirst(): Workout[] {
  return Array.from(s.workouts.values()).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.completedAt || "") < (b.completedAt || "") ? 1 : -1));
}
/** Has anything actually been recorded in it? (Opening a session doesn't count.) */
export function hasContent(w: Workout): boolean { return w.completed || !!w.notes || workoutSets(w.key).some((x) => x.done || x.weight || x.amount); }
export function finished(): Done[] {
  return Array.from(s.workouts.values()).filter((w) => w.completed && w.planVersion === planVersion() && w.snapshot)
    .map((w) => ({ key: w.snapshot!.key, date: w.date, effort: w.effort }));
}
export function suggestion(date: string): Suggestion | null { const p = planOn(date); return p && suggest(p, finished(), date); }

/** A session's own key, e.g. "lower@2027-01-08" (or "…~2" for a second one that day). */
export function sessionKeyFor(planKey: string, date: string): string {
  let sk = planKey + "@" + date;
  for (let n = 2; s.workouts.get(planVersion() + "|" + sk)?.completed; n++) sk = planKey + "@" + date + "~" + n;
  return sk;
}
/** The session with that key: the one already started, or a new one that is only shown on
    screen and not saved until you log something in it. */
export function sessionByKey(sk: string): Workout | null {
  const have = s.workouts.get(planVersion() + "|" + sk);
  if (have) return have;
  const m = /^([a-z0-9-]+)@(\d{4}-\d{2}-\d{2})(~\d+)?$/.exec(sk);
  if (!m) return null;
  const date = m[2], p = planOn(date), snap = p && snapshotOf(p, m[1], date);
  if (!snap) return null;
  return {
    key: planVersion() + "|" + sk, id: uuid(), planVersion: planVersion(), sessionKey: sk, date, completed: false, completedAt: null, notes: "",
    title: snap.name, type: snap.type, snapshot: snap, minutes: "", effort: null, conditioningFormat: null, legacy: false, inDb: false,
  };
}
/** Keep a session in memory from its first change onwards. */
function keep(w: Workout): Workout {
  const have = s.workouts.get(w.key);
  if (have) return have;
  s.workouts.set(w.key, w);
  return w;
}

/** Write the workout row as it is in memory now. If the same session was created on
    another device in the meantime, adopt that row's id instead of failing forever. */
async function pushWorkout(w: Workout): Promise<void> {
  const minutes = parseWhole(w.minutes, "minutes", w.title);
  const row = () => ({
    id: w.id, user_id: userId, plan_version: w.planVersion, plan_session_key: w.sessionKey, performed_on: w.date,
    completed: w.completed, completed_at: w.completedAt, notes: w.notes, conditioning_format: w.conditioningFormat,
    title: w.title, session_type: w.type, plan_snapshot: w.snapshot, minutes, effort: w.effort,
  });
  try {
    await upsertOne("workouts", row(), "id");
  } catch (e) {
    if ((e as DbError).code !== "23505" || !w.sessionKey) throw e;
    const { data, error } = await supabase.from("workouts").select("id").eq("plan_version", w.planVersion).eq("plan_session_key", w.sessionKey).limit(1);
    if (error || !data || !data[0]) throw e;
    w.id = String(data[0].id);
    await upsertOne("workouts", row(), "id");
  }
  w.inDb = true;
}
export const workoutSaveKey = (w: Workout) => "workout:" + w.key;
function label(w: Workout) { return w.title + ", " + dayDate(w.date); }
function saveWorkout(w: Workout, delayMs = 0) { queue.save(workoutSaveKey(w), label(w), () => pushWorkout(w), delayMs); emit(); }

export function editWorkout(w0: Workout, patch: Partial<Pick<Workout, "notes" | "minutes" | "effort">>, delayMs = 0) {
  const w = keep(w0);
  Object.assign(w, patch);
  saveWorkout(w, delayMs);
}
export function setFinished(w0: Workout, done: boolean) {
  const w = keep(w0);
  w.completed = done;
  w.completedAt = done ? new Date().toISOString() : null;
  saveWorkout(w);
}

// ---------------- sets ----------------
export function workoutSets(workoutKey: string): SetEntry[] {
  return Array.from(s.sets.values()).filter((e) => e.workoutKey === workoutKey).sort((a, b) => a.index - b.index);
}
export function setsOf(workoutKey: string, exercise: string): SetEntry[] { return workoutSets(workoutKey).filter((e) => e.exercise === exercise); }
export function setAt(w: Workout, exercise: string, index: number): SetEntry | undefined { return s.sets.get(setKey(w.key, "main", exercise, index)); }
export const setSaveKey = (w: Workout, exercise: string, index: number) => "set:" + setKey(w.key, "main", exercise, index);

export function editSet(w0: Workout, item: PlanItem, index: number, patch: Partial<Pick<SetEntry, "weight" | "amount" | "done" | "effort">>, delayMs = 0) {
  const w = keep(w0), k = setKey(w.key, "main", item.name, index);
  let e = s.sets.get(k);
  if (!e) {
    e = { id: uuid(), workoutKey: w.key, kind: "main", exercise: item.name, segmentIndex: null, index, weight: "", amount: "", done: false, effort: null, inDb: false };
    s.sets.set(k, e);
  }
  Object.assign(e, patch);
  const entry = e;
  queue.save("set:" + k, label(w) + " — " + item.name + " set " + (index + 1), () => pushSet(w, entry, item.unit), delayMs);
  emit();
}

async function pushSet(w: Workout, e: SetEntry, unit: PlanItem["unit"]): Promise<void> {
  const what = e.exercise + " set " + (e.index + 1);
  const weight_kg = parseWeight(e.weight, what);   // validation first: bad input fails visibly
  const amount = parseWhole(e.amount, unit, what);
  if (!w.inDb) await pushWorkout(w);
  const row = () => ({
    id: e.id, user_id: userId, workout_id: w.id, kind: e.kind, exercise: e.exercise, segment_index: e.segmentIndex, set_index: e.index, weight_kg,
    reps: unit === "seconds" || unit === "metres" ? null : amount, seconds: unit === "seconds" ? amount : null, distance_m: unit === "metres" ? amount : null,
    done: e.done, effort: e.effort,
  });
  try {
    await upsertOne("sets", row(), "id");
  } catch (err) {
    if ((err as DbError).code !== "23505") throw err;
    const { data, error } = await supabase.from("sets").select("id").eq("workout_id", w.id).eq("kind", e.kind).eq("exercise", e.exercise).eq("set_index", e.index).limit(1);
    if (error || !data || !data[0]) throw err;
    e.id = String(data[0].id);
    await upsertOne("sets", row(), "id");
  }
  e.inDb = true;
}

function logged(e: SetEntry): LoggedSet {
  const n = (t: string) => { const v = Number(t.replace(",", ".")); return t.trim() === "" || !isFinite(v) ? null : v; };
  return { weight: n(e.weight), amount: n(e.amount), effort: e.effort };
}
const sameExercise = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The sets from the last time you did this exercise, before `w`. New plan only: the old
    plan's weights are from a different training level, so they aren't used as targets. */
export function lastTime(exercise: string, w: Workout | null, date: string): { date: string; sets: LoggedSet[] } | null {
  let best: Workout | null = null, bestSets: SetEntry[] = [];
  for (const x of s.workouts.values()) {
    if (x.legacy || x.key === w?.key || x.date > date || (best && x.date <= best.date)) continue;
    const done = workoutSets(x.key).filter((e) => e.done && sameExercise(e.exercise, exercise));
    if (done.length) { best = x; bestSets = done; }
  }
  return best && { date: best.date, sets: bestSets.map(logged) };
}
export function targetFor(item: PlanItem, w: Workout | null, date: string): NextTarget & { last: ReturnType<typeof lastTime> } {
  const last = lastTime(item.name, w, date);
  return { ...nextTarget(item, last?.sets || null), last };
}
export function loggedSets(w: Workout, exercise: string): LoggedSet[] { return setsOf(w.key, exercise).filter((e) => w.legacy || e.done).map(logged); }

/** Best set of each exercise by date, old plan included, for the charts. */
export function exerciseSeries(): { name: string; points: { date: string; kg: number; reps: string | null }[] }[] {
  const all = new Map<string, { name: string; days: Map<string, { kg: number; reps: string | null }> }>();
  for (const e of s.sets.values()) {
    const w = s.workouts.get(e.workoutKey), v = logged(e);
    if (!w || v.weight == null || (w.legacy ? !w.completed : !e.done)) continue;
    const k = e.exercise.toLowerCase();
    const x = all.get(k) || { name: e.exercise, days: new Map() };
    if (!w.legacy) x.name = e.exercise;
    const d = x.days.get(w.date);
    if (!d || v.weight > d.kg) x.days.set(w.date, { kg: v.weight, reps: e.amount || null });
    all.set(k, x);
  }
  return Array.from(all.values()).map((x) => ({ name: x.name, points: Array.from(x.days, ([date, d]) => ({ date, ...d })).sort((a, b) => (a.date < b.date ? -1 : 1)) }))
    .sort((a, b) => (a.points[a.points.length - 1].date < b.points[b.points.length - 1].date ? 1 : -1));
}

/** Put a workout described in the chat into the right session. Fills the first sets that
    aren't done yet, so nothing already logged is overwritten. */
export function logFromChat(a: Extract<ChatAction, { type: "log_workout" }>) {
  const w0 = sessionByKey(a.session + "@" + a.date);
  if (!w0) throw new Error("That session isn't in your plan.");
  const w = keep(w0);
  for (const x of a.exercises) {
    let item = w.snapshot!.items.find((i) => sameExercise(i.name, x.name));
    if (!item) {
      const metric = x.sets.some((q) => q.seconds != null) ? "seconds" : "reps";
      item = { id: "extra-" + (w.snapshot!.items.length + 1), name: x.name.trim().slice(0, 80), sets: x.sets.length, min: null, max: null, unit: metric, load: "kg", inc: 0 };
      w.snapshot = { ...w.snapshot!, items: [...w.snapshot!.items, item] };
    }
    let i = 0;
    for (const q of x.sets) {
      while (setAt(w, item.name, i)?.done) i++;
      const amount = item.unit === "seconds" ? q.seconds ?? q.reps : q.reps ?? q.seconds;
      editSet(w, item, i, { weight: q.weight_kg == null ? "" : String(q.weight_kg), amount: amount == null ? "" : String(amount), done: true, effort: q.effort });
    }
  }
  if (a.minutes != null) w.minutes = String(a.minutes);
  if (a.effort) w.effort = a.effort;
  if (a.notes.trim()) w.notes = w.notes.trim() ? w.notes.trim() + "\n" + a.notes.trim() : a.notes.trim();
  if (a.finished && !w.completed) { w.completed = true; w.completedAt = new Date().toISOString(); }
  saveWorkout(w);
}

// ---------------- notes for the coach ----------------
export function coachNotes(): string { return s.coachNotes; }
export function setCoachNotes(text: string, delayMs = 0) {
  s.coachNotes = text;
  queue.save("coach-notes", "About you", async () => { await upsertOne("user_settings", { user_id: userId, coach_notes: s.coachNotes }, "user_id"); }, delayMs);
  emit();
}

// ---------------- best lifts ----------------
export function oneRepMaxHistory(): OneRepMaxEntry[] { return s.oneRepMaxes; }
export function bestLifts(): Partial<Record<Lift, OneRepMaxEntry>> {
  const out: Partial<Record<Lift, OneRepMaxEntry>> = {};
  for (const r of s.oneRepMaxes) { const c = out[r.lift]; if (!c || r.recordedAt >= c.recordedAt) out[r.lift] = r; }
  return out;
}
export function saveOneRepMax(lift: Lift, kg: number) {
  if (!isFinite(kg) || kg < 0 || bestLifts()[lift]?.kg === kg) return;
  const e: OneRepMaxEntry = { id: uuid(), lift, kg, source: "manual", recordedAt: new Date().toISOString() };
  s.oneRepMaxes = s.oneRepMaxes.concat(e);
  queue.save("1rm:" + e.id, LIFTS.find((l) => l.key === lift)!.name + " best " + kg + " kg", async () => {
    await upsertOne("one_rep_maxes", { id: e.id, user_id: userId, lift, kg, source: e.source, recorded_at: e.recordedAt }, "id");
  });
  emit();
}

// ---------------- bodyweight ----------------
export function bodyweightEntries(): BodyweightEntry[] {
  return Array.from(s.bodyweight.values()).sort((a, b) => (a.measuredOn < b.measuredOn ? 1 : -1));
}
export function weighIns(): WeighIn[] {
  return bodyweightEntries().map((b) => ({ date: b.measuredOn, kg: Number(b.weight.replace(",", ".")) })).filter((b) => isFinite(b.kg) && b.kg > 0);
}
export function bodyweightSaveKey(date: string) { return "bw:" + date; }
export function logBodyweight(date: string, text: string) {
  let e = s.bodyweight.get(date);
  if (!e) { e = { id: null, measuredOn: date, weight: text }; s.bodyweight.set(date, e); }
  e.weight = text;
  const entry = e;
  queue.save(bodyweightSaveKey(date), "Weight for " + dayDate(date), async () => {
    const kg = parseWeight(entry.weight, "bodyweight");
    if (kg == null || kg <= 0 || kg >= 500) throw new Error("Enter your bodyweight in kg.");
    const saved = await upsertOne("bodyweight", { user_id: userId, measured_on: entry.measuredOn, weight_kg: kg }, "user_id,measured_on");
    entry.id = String(saved.id);
  });
  emit();
}

// ---------------- chat ----------------
export function chatMessages(): ChatMessage[] { return s.chat; }
export function saveChatMessage(m: ChatMessage) {
  if (!s.chat.includes(m)) s.chat = s.chat.concat(m);
  queue.save("chat:" + m.id, m.role === "user" ? "Your message" : "Coach's reply", async () => {
    await upsertOne("chat_messages", { id: m.id, user_id: userId, role: m.role, content: m.text, actions: m.actions, created_at: m.createdAt }, "id");
  });
  emit();
}
export function newChatMessage(role: ChatMessage["role"], text: string, actions: ChatAction[] = []): ChatMessage {
  return { id: uuid(), role, text, actions, createdAt: new Date().toISOString() };
}
