/* store.ts — the app's data while it's open.

   - The database (Supabase) is where data lives. On opening, everything is loaded from it.
   - Every change updates the screen at once and queues a save through SaveQueue, which
     drives the saving / saved / waiting / failed indicator.
   - Until the database confirms a change, it is also held on the phone (phone.ts), so no
     signal or a closed app can't lose it. Sending the same entry twice is harmless: each
     has its own id, and the database allows one row per session, set and weigh-in day.
   - The phone also keeps a copy of the plan and recent sessions. With no signal the app
     opens from that copy, then swaps in the database's version as soon as it can.
   - Values you type are kept exactly as typed (text). They are checked and converted when
     sent, so a bad value fails visibly instead of being silently changed or dropped.
   - Each workout keeps its own copy of what was planned that day (its snapshot), so
     changing the plan can never change a past session. */
import { forgetLogin, friendlyError, isNoConnection, needLogin } from "../lib/supabase";
import { SaveQueue } from "./saveQueue";
import * as phone from "./phone";
import { forgetPictures, removeFiles } from "./files";
import { deleteUpTo, deleteWhere, fetchAll, fetchIfThere, findId, isClash, isOrphan, upsertMany, upsertOne } from "./db";
import { noRows, ROW_KINDS, ROWS, toItem, toRow, type RowKind, type Rows, type RowTypes } from "./tables";
import { addDays, dayDate, isDate, todayDate, localDay } from "../lib/dates";
import { LEGACY_VERSION, legacyName } from "../lib/programme";
import { changeProblem, describeChange, isLive, numbered, planAt, pushedBack, snapshotOf, type ChangeBody, type Load, type Plan, type PlanChange, type PlanItem, type SessionType, type Snapshot, type Unit } from "../lib/plan";
import { LIGHTER, nextTarget, shorten, suggest, weekAhead, type DayAhead, type Done, type Effort, type LoggedSet, type Move, type NextTarget, type Suggestion, type WeighIn } from "../lib/training";
import { CHECKS, isCheckKind, type CheckKind, type CheckResult } from "../lib/checkins";
import type { ChatAction } from "../coach/actions";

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
  weight: string; amount: string; unit: Unit;   // amount = reps, seconds or metres, depending on the exercise
  done: boolean; effort: Effort | null; note: string;
}
export interface BodyweightEntry { id: string | null; measuredOn: string; weight: string }
export type Lift = "squat" | "bench" | "deadlift" | "pullup";
export const LIFTS: { key: Lift; name: string }[] = [
  { key: "squat", name: "Squat" }, { key: "bench", name: "Bench press" }, { key: "deadlift", name: "Deadlift" }, { key: "pullup", name: "Pull-up (added kg)" },
];
export interface OneRepMaxEntry { id: string; lift: Lift; kg: number; source: string; recordedAt: string }
export interface ChatMessage { id: string; role: "user" | "assistant"; text: string; actions: ChatAction[]; createdAt: string }
export interface Prefs {
  rest: { on: boolean; main: number; other: number; sound: boolean };   // seconds
  lastExportAt: string | null; exportLaterUntil: string | null;
  /** Insights: what order its widgets are in, and which are off. See data/home.ts. */
  home: { order: string[]; hidden: string[]; /** Which of the small tiles are switched off. */ tiles: string[]; /** Layouts from before this number get the new order: see data/home.ts. */ v: number };
  /** Coach reads its replies out loud. */
  speak: boolean;
  /** When Garmin last sent anything, the day its key runs out, and the first day it may fetch by
      itself: set when you erase the older ones, so they don't come straight back. */
  garmin: { lastSyncAt: string | null; keyEnds: string | null; from: string | null; /** Which kinds of figure have been fetched so far: see data/garmin.ts. */ kinds: number };
  /** The last weekly check-in you dealt with: that week's Monday, and what you chose. */
  review: { week: string; did: string } | null;
  /** The day you said you were fine to train as planned after a poor night, and the last day you chose to rest. */
  fineOn: string | null; restOn: string | null;
  /** Suggestions you've put away, and the day each can come back. */
  notNow: Record<string, string>;
  /** Meal ideas you've said aren't for you. */
  notMe: string[];
  /** The day you started fresh. Use dayOne(), which waits until that day has come. */
  startedOn: string | null;
}

export interface StoredPlan { plan: Plan; activated: string }   // the one activated last is in use

type Phase = "signed-out" | "loading" | "ready" | "error";

// ---------------- state ----------------
const queue = new SaveQueue(undefined, friendlyError, isNoConnection);
let phase: Phase = "signed-out";
let loadError: string | null = null;
let loadedAt: number | null = null;
let userId = "";
let email = "";

interface Loaded {
  level: 0 | 1 | 2 | 3;             // how far the database is: 0 = first file only, 1 = FAT2FIT, 2 = stage 1, 3 = stage 2
  partial: boolean;                 // from the phone's copy: recent sessions only
  coachNotes: string; prefs: Prefs; plan: Plan | null; plans: StoredPlan[]; changes: PlanChange[]; chat: ChatMessage[];
  workouts: Map<string, Workout>; sets: Map<string, SetEntry>;
  bodyweight: Map<string, BodyweightEntry>; oneRepMaxes: OneRepMaxEntry[]; checks: CheckResult[];
  rows: Rows;                       // food, saved foods and meals, photos, Garmin (see tables.ts)
}
function readPrefs(p: unknown): Prefs {
  const o = (p || {}) as Partial<Prefs>, r = (o.rest || {}) as Partial<Prefs["rest"]>;
  const secs = (n: unknown, or: number) => (typeof n === "number" && n >= 10 && n <= 900 ? Math.round(n) : or);
  const words = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string") : []), word = (x: unknown) => (typeof x === "string" && x ? x : null);
  // Settings this version doesn't know about are kept: a newer version may have written them.
  return {
    ...o, rest: { on: r.on !== false, main: secs(r.main, 120), other: secs(r.other, 90), sound: r.sound !== false }, lastExportAt: o.lastExportAt || null, exportLaterUntil: o.exportLaterUntil || null,
    home: { order: words(o.home?.order), hidden: words(o.home?.hidden), tiles: words(o.home?.tiles), v: typeof o.home?.v === "number" ? o.home.v : 0 }, speak: o.speak === true,
    garmin: { lastSyncAt: word(o.garmin?.lastSyncAt), keyEnds: word(o.garmin?.keyEnds), from: word(o.garmin?.from), kinds: typeof o.garmin?.kinds === "number" ? o.garmin.kinds : 1 }, review: word(o.review?.week) ? { week: o.review!.week, did: word(o.review!.did) || "" } : null, fineOn: word(o.fineOn), restOn: word(o.restOn),
    notNow: Object.fromEntries(Object.entries(o.notNow && typeof o.notNow === "object" ? o.notNow : {}).filter((x): x is [string, string] => typeof x[1] === "string")),
    notMe: words(o.notMe), startedOn: isDate(o.startedOn) ? o.startedOn : null,
  };
}
const empty = (): Loaded => ({ level: 3, partial: false, coachNotes: "", prefs: readPrefs(null), plan: null, plans: [], changes: [], chat: [], workouts: new Map(), sets: new Map(), bodyweight: new Map(), oneRepMaxes: [], checks: [], rows: noRows() });
const inUse = (all: StoredPlan[]) => all.reduce<StoredPlan | null>((m, p) => (!m || p.activated > m.activated ? p : m), null)?.plan || null;
let s: Loaded = empty();
/** Moves on every change and every confirmed save, so a reload that started before one of
    them is thrown away instead of putting older data on screen. */
let version = 0;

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
const keyOf = (e: SetEntry) => setKey(e.workoutKey, e.kind, e.exercise, e.index);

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

// ---------------- held on the phone until confirmed ----------------
type Kind = "plan" | "change" | "workout" | "set" | "erase" | "weight" | "check" | "row" | "best" | "notes" | "prefs" | "chat";
interface Gone { gone: true }
type HeldRow = { [K in RowKind]: { t: K; item: RowTypes[K]; gone?: true } }[RowKind];
type HeldSet = { entry: SetEntry; workout: Workout } | (Gone & { entry: SetEntry; workout: Workout });

/** Save something: on screen now, held on the phone, and off to the database. */
function save(kind: Kind, key: string, label: string, data: unknown, run: () => Promise<void>, delayMs = 0) {
  version++;
  void phone.hold(userId, { kind, key, label, data }, (worked) => { if (!worked) emit(); });
  queue.save(key, label, run, delayMs);
  emit();
}
function forget(key: string) { queue.drop(key); void phone.release(userId, key); }
queue.onSaved = (key) => { version++; void phone.release(userId, key); copySoon(); };

/** What each held entry does to freshly loaded data, and how it is sent again. */
const HELD: Record<Kind, { apply: (d: Loaded, x: never) => void; send: (x: never) => void }> = {
  plan: { apply: (d, x: StoredPlan) => { d.plans = d.plans.filter((p) => p.plan.id !== x.plan.id).concat({ ...x, plan: numbered(x.plan) }); d.plan = inUse(d.plans); }, send: (x: StoredPlan) => savePlan(x.plan, x.activated) },
  change: { apply: (d, c: PlanChange) => { d.changes = d.changes.filter((x) => x.id !== c.id).concat(c); }, send: (c: PlanChange) => saveChange(c) },
  workout: {
    apply: (d, w: Workout) => { const db = d.workouts.get(w.key); d.workouts.set(w.key, { ...w, id: db ? db.id : w.id, inDb: !!db?.inDb }); },
    send: (x: Workout) => { const w = s.workouts.get(x.key); if (w) saveWorkout(w); },
  },
  set: {
    apply: (d, x: HeldSet) => {
      const k = keyOf(x.entry);
      if ("gone" in x) { d.sets.delete(k); return; }
      if (!d.workouts.has(x.workout.key)) d.workouts.set(x.workout.key, { ...x.workout, inDb: false });
      d.sets.set(k, { ...x.entry, id: d.sets.get(k)?.id || x.entry.id });
    },
    send: (x: HeldSet) => { if (s.workouts.has(x.workout.key)) saveSet(s.sets.get(keyOf(x.entry)) || x.entry); },
  },
  erase: {
    apply: (d, x: { id: string; key: string }) => {
      if (d.workouts.get(x.key)?.id !== x.id) return;
      d.workouts.delete(x.key);
      for (const [k, e] of d.sets) if (e.workoutKey === x.key) d.sets.delete(k);
    },
    send: (x: { id: string; key: string; label: string }) => eraseWorkout(x),
  },
  weight: {
    apply: (d, x: BodyweightEntry & Partial<Gone>) => { if (x.gone) d.bodyweight.delete(x.measuredOn); else d.bodyweight.set(x.measuredOn, { ...x }); },
    send: (x: BodyweightEntry) => saveWeight(x.measuredOn),
  },
  check: {
    apply: (d, x: CheckResult & Partial<Gone>) => { d.checks = d.checks.filter((c) => c.id !== x.id); if (!x.gone) d.checks.push(x); },
    send: (x: CheckResult) => saveCheck(x),
  },
  row: {
    apply: (d, x: HeldRow) => { const m = d.rows[x.t] as Map<string, unknown> | undefined; if (x.gone) m?.delete(x.item.id); else m?.set(x.item.id, x.item); },
    send: (x: HeldRow) => { if (x.t in ROWS) saveRow(x.t, x.item as never); },
  },
  best: { apply: (d, x: OneRepMaxEntry) => { if (!d.oneRepMaxes.some((b) => b.id === x.id)) d.oneRepMaxes.push(x); }, send: (x: OneRepMaxEntry) => saveBest(x) },
  notes: { apply: (d, x: string) => { d.coachNotes = x; }, send: () => setCoachNotes(s.coachNotes) },
  prefs: { apply: (d, x: Prefs) => { d.prefs = readPrefs(x); }, send: () => setPrefs({}) },
  chat: { apply: (d, m: ChatMessage) => { d.chat = d.chat.filter((x) => x.id !== m.id).concat(m).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)); }, send: (m: ChatMessage) => saveChatMessage(m) },
};
function overlay(d: Loaded, held: phone.Held[]): Loaded {
  for (const h of held) HELD[h.kind as Kind]?.apply(d, h.data as never);
  return d;
}

/** Is any part of this session still waiting for signal? */
export function isWaiting(w: Workout): boolean { return queue.waiting().some((x) => x.key === workoutSaveKey(w) || x.key.startsWith("set:" + w.key + "|")); }
export const phoneStorageWorks = phone.working;

// ---------------- the phone's copy ----------------
const COPY_VERSION = 2, COPY_DAYS = 90;
interface Copy { v: number; level: Loaded["level"]; coachNotes: string; prefs: Prefs; plan: Plan | null; plans?: StoredPlan[]; changes: PlanChange[]; workouts: Workout[]; sets: SetEntry[]; bodyweight: BodyweightEntry[]; oneRepMaxes: OneRepMaxEntry[]; checks: CheckResult[]; rows: { [K in RowKind]?: RowTypes[K][] } }

function writeCopy() {
  if (phase !== "ready" || !userId) return;
  const since = addDays(todayDate(), -COPY_DAYS);
  const workouts = Array.from(s.workouts.values()).filter((w) => w.date >= since), keys = new Set(workouts.map((w) => w.key));
  const copy: Copy = {
    v: COPY_VERSION, level: s.level, coachNotes: s.coachNotes, prefs: s.prefs, plan: s.plan, plans: s.plans, changes: s.changes, workouts,
    sets: Array.from(s.sets.values()).filter((e) => keys.has(e.workoutKey)), bodyweight: Array.from(s.bodyweight.values()).filter((b) => b.measuredOn >= since),
    oneRepMaxes: s.oneRepMaxes, checks: s.checks.filter((c) => c.date >= since),
    rows: Object.fromEntries(ROW_KINDS.map((k) => { const day = ROWS[k].day as ((x: unknown) => string) | undefined; return [k, Array.from<unknown>(s.rows[k].values()).filter((x) => !day || day(x) >= since)]; })),
  };
  void phone.keepCopy(userId, copy);
}
let copyTimer: ReturnType<typeof setTimeout> | undefined;
function copySoon() { clearTimeout(copyTimer); copyTimer = setTimeout(copyNow, 1000); }
/** Write it now, if it's due. Timers stop when the phone's locked, so leaving the app can't wait for one. */
export function copyNow() { if (copyTimer == null) return; clearTimeout(copyTimer); copyTimer = undefined; writeCopy(); }
function fromCopy(c: Copy): Loaded {
  const rows = noRows();
  for (const k of ROW_KINDS) for (const x of c.rows[k] || []) (rows[k] as Map<string, unknown>).set(x.id, x);
  return { ...empty(), level: c.level, partial: true, coachNotes: c.coachNotes, prefs: readPrefs(c.prefs), plan: c.plan, plans: c.plans || (c.plan ? [{ plan: c.plan, activated: "" }] : []), changes: c.changes, oneRepMaxes: c.oneRepMaxes, checks: c.checks,
    workouts: new Map(c.workouts.map((w) => [w.key, w])), sets: new Map(c.sets.map((e) => [keyOf(e), e])), bodyweight: new Map(c.bodyweight.map((b) => [b.measuredOn, b])), rows };
}

// ---------------- load / sign-in / sign-out ----------------
export function getPhase() { return phase; }
export function getLoadError() { return loadError; }
export function getLoadedAt() { return loadedAt; }
export function getEmail() { return email; }
export function getUserId() { return userId; }
/** The FAT2FIT database update hasn't been run, so there's nowhere to keep a plan. */
export function needsUpdate() { return s.level < 1; }
/** Neither has the stage 1 update: set notes, check-in results and settings wait for it. */
export function needsStage1() { return s.level < 2; }
/** Nor the stage 2 update: food, photos and Garmin wait for it. */
export function needsStage2() { return s.level < 3; }
/** Showing the phone's copy, not the database's latest. */
export function isPartial() { return s.partial; }

export const toChange = (r: Record<string, unknown>) => ({
  id: String(r.id), planId: String(r.plan_id), kind: r.kind, payload: r.payload, from: String(r.effective_from),
  to: (r.effective_to as string) || null, summary: String(r.summary || ""), source: r.source, undoneAt: (r.undone_at as string) || null, createdAt: String(r.created_at),
}) as PlanChange;
async function fetchEverything(): Promise<Loaded> {
  await needLogin();
  const [[st, wo, se, bw, orm, pl, ch, msgs, ci], simple] = await Promise.all([Promise.all([
    fetchAll("user_settings", "user_id"), fetchAll("workouts", "created_at"), fetchAll("sets", "created_at"),
    fetchAll("bodyweight", "measured_on"), fetchAll("one_rep_maxes", "recorded_at"),
    fetchIfThere("plans", "activated_at"), fetchIfThere("plan_changes", "created_at"), fetchIfThere("chat_messages", "created_at"),
    fetchIfThere("check_ins", "created_at"),
  ]), Promise.all(ROW_KINDS.map((k) => fetchIfThere(ROWS[k].table, ROWS[k].order)))]);
  const out = empty();
  out.level = !pl || !ch || !msgs ? 0 : !ci ? 1 : simple.includes(null) ? 2 : 3;
  ROW_KINDS.forEach((k, i) => { for (const r of simple[i] || []) (out.rows[k] as Map<string, unknown>).set(String(r.id), toItem(k, r)); });
  out.coachNotes = String(st[0]?.coach_notes || "");
  out.prefs = readPrefs(st[0]?.prefs);

  out.plans = (pl || []).map((r) => ({ plan: numbered({ ...(r.doc as Plan), id: String(r.id) }), activated: String(r.activated_at) }));
  out.plan = inUse(out.plans);
  out.changes = (ch || []).map(toChange);
  out.chat = (msgs || []).map((r) => ({ id: String(r.id), role: r.role as ChatMessage["role"], text: String(r.content || ""), actions: (r.actions as ChatAction[]) || [], createdAt: String(r.created_at) }));

  const byId = new Map<string, Workout>();
  for (const r of wo) {
    const planVer = String(r.plan_version), sk = (r.plan_session_key as string) || null;
    const snap = (r.plan_snapshot as Snapshot) || null, legacy = planVer === LEGACY_VERSION;
    const w: Workout = {
      key: sk ? planVer + "|" + sk : "id|" + r.id, id: String(r.id), planVersion: planVer, sessionKey: sk, date: String(r.performed_on),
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
    const planned = w.snapshot?.items.find((i) => i.name === String(r.exercise))?.unit;
    const e: SetEntry = {
      id: String(r.id), workoutKey: w.key, kind: String(r.kind), exercise: String(r.exercise),
      segmentIndex: r.segment_index == null ? null : Number(r.segment_index), index: Number(r.set_index), weight: numText(r.weight_kg),
      amount: numText(r.reps ?? r.seconds ?? r.distance_m), unit: r.seconds != null ? "seconds" : r.distance_m != null ? "metres" : planned || "reps",
      done: !!r.done, effort: (r.effort as Effort) || null, note: String(r.note || ""),
    };
    out.sets.set(keyOf(e), e);
  }
  for (const r of bw) out.bodyweight.set(String(r.measured_on), { id: String(r.id), measuredOn: String(r.measured_on), weight: numText(r.weight_kg) });
  out.oneRepMaxes = orm.map((r) => ({ id: String(r.id), lift: r.lift as Lift, kg: Number(r.kg), source: String(r.source), recordedAt: String(r.recorded_at) }));
  out.checks = (ci || []).filter((r) => isCheckKind(r.kind)).map((r) => ({ id: String(r.id), kind: r.kind as CheckKind, date: String(r.measured_on), result: (r.result || {}) as Record<string, number>, note: String(r.note || ""), createdAt: String(r.created_at) }));
  return out;
}

/** Open the app for this person. With a copy on the phone the screen is up at once, signal
    or not, and the database's version follows. */
export async function load(user: { id: string; email?: string | null }): Promise<void> {
  userId = user.id; email = user.email || "";
  phase = "loading"; loadError = null; emit();
  const [copy, held] = await Promise.all([phone.copyOf(user.id), phone.held(user.id)]);
  if (userId !== user.id) return;
  heldRead = held !== null;
  if (copy && (copy.data as Copy).v === COPY_VERSION) {
    s = overlay(fromCopy(copy.data as Copy), held || []); loadedAt = copy.at; phase = "ready";
    sendHeld(held || []); void refresh();
  } else {
    try {
      const d = overlay(await fetchEverything(), held || []);
      if (userId !== user.id) return;
      s = d; loadedAt = Date.now(); phase = "ready";
      sendHeld(held || []); copySoon();
    } catch (e) {
      if (userId !== user.id) return;
      loadError = friendlyError(e); phase = "error";
    }
  }
  emit();
}
/** iPhones sometimes leave storage unanswered right after launch. If that happened, look
    again: there may be unsent entries in it. Anything you've since changed wins. */
let heldRead = true;
async function lookAgain(): Promise<void> {
  const who = userId, held = await phone.held(who);
  if (!held || userId !== who || heldRead) return;
  heldRead = true;
  const mine = new Set(queue.unsaved()), found = held.filter((h) => !mine.has(h.key));
  s = overlay(s, found); sendHeld(found); emit();
}
function sendHeld(held: phone.Held[]) { for (const h of held) HELD[h.kind as Kind]?.send(h.data as never); }

/** Bring the screen up to date with the database. Held entries are laid back on top, and if
    anything changes or is being saved meanwhile the result is thrown away and tried again
    later, so this can never replace what you typed. If it fails, the screen simply stays. */
let fetching = false, lastTry = 0;
export async function refresh(minAgeMs = 0): Promise<boolean> {
  if (phase !== "ready" || fetching || queue.busy() || navigator.onLine === false) return false;
  if (!s.partial && loadedAt && Date.now() - loadedAt < minAgeMs) return false;
  const who = userId, before = version;
  fetching = true; lastTry = Date.now();
  let took = false;
  try {
    const d = await fetchEverything(), held = (await phone.held(who)) || [];
    // If the phone couldn't hold an unsent entry, the screen is the only place it exists.
    const keys = new Set(held.map((h) => h.key)), onlyHere = queue.unsaved().some((k) => !k.startsWith("import:") && !keys.has(k));
    if (phase === "ready" && userId === who && version === before && !queue.busy() && !onlyHere) {
      s = overlay(d, held); loadedAt = Date.now(); took = true;
      copySoon(); emit();
    }
  } catch { /* keep what's on screen */ }
  fetching = false;
  return took;
}
/** Try again whatever is waiting for signal. Called when signal returns, when the app comes
    back on screen, and every so often. */
export function nudge() {
  if (phase !== "ready") return;
  if (!heldRead) void lookAgain();
  if (navigator.onLine === false) return;
  queue.resume();
  if (s.partial) void refresh();
}
// As soon as saving has finished, swap the phone's copy for the real thing.
queue.subscribe(() => { if (s.partial && !queue.busy() && Date.now() - lastTry > 3000) void refresh(); });

let leftBehind = 0;
/** Entries still on this phone after being signed out by the server, not by you. */
export function heldAfterSignOut() { return leftBehind; }
export function signedOut() {
  const who = userId;
  clearTimeout(copyTimer);
  queue.clear();
  forgetPictures();
  phase = "signed-out"; userId = ""; email = ""; loadedAt = null; s = empty(); aside = null; leftBehind = 0;
  emit();
  if (who) void phone.held(who).then((h) => { if (!userId) { leftBehind = h?.length || 0; emit(); } });
}
/** Everything on this phone that the database hasn't got, sent or not from this visit. */
export async function unsentCount(): Promise<number> {
  const keys = new Set((await phone.held(userId) || []).map((h) => h.key));
  for (const k of queue.unsaved()) keys.add(k);
  return keys.size;
}
/** You tapped Sign out: nothing of yours stays on the phone. Works with no signal. */
export async function signOut(): Promise<void> {
  const who = userId;
  signedOut();
  await phone.wipe(who);
  leftBehind = 0;
  await forgetLogin();
  emit();
}

// ---------------- settings ----------------
export function prefs(): Prefs { return s.prefs; }
export function setPrefs(patch: Partial<Prefs>, delayMs = 0) {
  if (s.level < 2) return;
  s.prefs = readPrefs({ ...s.prefs, ...patch });
  save("prefs", "prefs", "Settings", s.prefs, async () => { await upsertOne("user_settings", { user_id: userId, prefs: s.prefs }, "user_id"); }, delayMs);
}

/** The first day that counts, once it's come, or "". Anything from before it stays in History, but
    no total, average, chart or target includes it. */
export function dayOne(today?: string): string { const d = s.prefs.startedOn; return d && d <= (today || todayDate()) ? d : ""; }

// ---------------- the plan ----------------
export function basePlan(): Plan | null { return s.plan; }
export function planOn(date: string): Plan | null { return s.plan && planAt(s.plan, s.changes, date); }
/** Your plan as it stands, and the day to show it for: today, or its first or last day when
    today is outside it. */
export function currentPlan(): { plan: Plan; when: string } | null {
  const today = todayDate(), p = planOn(today);
  if (!p) return null;
  const when = today < p.startsOn ? p.startsOn : today > p.endsOn ? p.endsOn : today;
  return { plan: planOn(when)!, when };
}
/** Newest first, this plan only. */
export function planChanges(): PlanChange[] {
  const id = s.plan?.id;
  return s.changes.filter((c) => c.planId === id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
const planVersion = () => "plan:" + s.plan?.id;

function savePlan(p: Plan, activated: string) {
  save("plan", "plan:" + p.id, "Training plan “" + p.name + "”", { plan: p, activated }, async () => {
    await upsertOne("plans", { id: p.id, user_id: userId, name: p.name, starts_on: p.startsOn, ends_on: p.endsOn, doc: p, activated_at: activated }, "id");
  });
}
/** Use this plan from now on. The one before it stays, so you can go back to it. */
export function loadPlan(p: Plan) {
  const activated = new Date().toISOString();
  s.plan = numbered(p); s.plans = s.plans.filter((x) => x.plan.id !== p.id).concat({ plan: s.plan, activated });
  savePlan(p, activated);
}
/** Plans you used before this one, newest first. */
export function earlierPlans(): Plan[] { return s.plans.filter((p) => p.plan.id !== s.plan?.id).sort((a, b) => (a.activated < b.activated ? 1 : -1)).map((p) => p.plan); }
export function planById(id: string): Plan | null { return s.plans.find((p) => p.plan.id === id)?.plan || null; }

function saveChange(c: PlanChange) {
  save("change", "change:" + c.id, "Plan change: " + c.summary, c, async () => {
    await upsertOne("plan_changes", {
      id: c.id, user_id: userId, plan_id: c.planId, kind: c.kind, payload: c.payload, effective_from: c.from, effective_to: c.to,
      summary: c.summary, source: c.source, undone_at: c.undoneAt, created_at: c.createdAt,
    }, "id");
  });
}

const FIRST_KINDS = ["set_exercise", "add_exercise", "remove_exercise", "set_stage", "set_phase"];   // all the first database file allows
const IN_SESSION = ["set_exercise", "add_exercise", "remove_exercise", "set_stage", "adjust_session"];   // these change what's in a session
/** The plan that day without any "short on time" or "lighter" changes, so a new one replaces the old. */
export function uncut(date: string): Plan | null { return s.plan && planAt(s.plan, s.changes.filter((c) => c.kind !== "adjust_session"), date); }
/** Why this change can't be made, or null. Changes only ever apply from today onwards. */
export function changeBlocked(body: ChangeBody, from: string): string | null {
  const p = body.kind === "adjust_session" ? uncut(from) : planOn(from);
  if (!p || !s.plan) return "Load your training plan first.";
  if (s.level < 2 && !FIRST_KINDS.includes(body.kind)) return "Run the database update on Insights first.";
  if (from < todayDate()) return "Plan changes start today at the earliest. Past days stay as they were.";
  if (from > p.endsOn) return "That's after your plan ends.";
  if (body.kind === "move_session" && body.payload.day < from) return "Pick today or a later day.";
  return changeProblem(p, body);
}
export function changePlan(body: ChangeBody, from: string, to: string | null, source: "app" | "chat" = "app"): string {
  const no = changeBlocked(body, from);
  if (no) throw new Error(no);
  const c = { ...body, id: uuid(), planId: s.plan!.id, from, to, summary: describeChange(planOn(from)!, body), source, undoneAt: null, createdAt: new Date().toISOString() } as PlanChange;
  s.changes = s.changes.concat(c);
  saveChange(c); refreshOpenWorkouts(c);
  return c.id;
}
export function undoChange(id: string) {
  const was = s.changes.find((x) => x.id === id);
  if (!was || was.undoneAt) return;
  const c = { ...was, undoneAt: new Date().toISOString() };
  s.changes = s.changes.map((x) => (x.id === id ? c : x));
  saveChange(c); refreshOpenWorkouts(c);
}

/** Put one session on another day. Moving it again replaces the earlier move. */
export function moveSession(session: string, day: string, source: "app" | "chat" = "app"): string {
  const today = todayDate(), body: ChangeBody = { kind: "move_session", payload: { session, day } };
  const no = changeBlocked(body, today);
  if (no) throw new Error(no);
  for (const m of moves(today)) if (m.key === session) undoChange(m.id);
  return changePlan(body, today, day, source);
}
/** Make one session shorter or lighter on one day. Doing it again replaces the last time. */
export function adjustment(session: string, date: string, minutes: number, lighter: boolean): ChangeBody | null {
  const p = uncut(date), x = p?.sessions.find((y) => y.key === session), snap = p && snapshotOf(p, session, date);
  if (!x || !snap) return null;
  const mins = Math.min(minutes || x.minutes, x.minutes);
  return { kind: "adjust_session", payload: { session, minutes: mins, ease: lighter ? LIGHTER : 1, keep: shorten(x, snap.items, mins, lighter) } };
}
export function adjusted(session: string, date: string): PlanChange | undefined { return planChanges().find((c) => c.kind === "adjust_session" && c.payload.session === session && isLive(c, date)); }
export function adjustSession(session: string, date: string, minutes: number, lighter: boolean, source: "app" | "chat" = "app"): string {
  const body = adjustment(session, date, minutes, lighter), no = body ? changeBlocked(body, date) : "That session isn't in your plan.";
  if (!body || no) throw new Error(no!);
  const was = adjusted(session, date);
  if (was && was.from === was.to) undoChange(was.id);   // a whole lighter week stays, with this day on top of it
  return changePlan(body, date, date, source);
}
const allLighter = (today: string) => (uncut(today)?.sessions || []).flatMap((x) => { const body = x.type === "weights" ? adjustment(x.key, today, 0, true) : null; return body?.kind === "adjust_session" && body.payload.keep.length ? [body] : []; });
/** Why the week can't be made lighter, or null. */
export function lighterWeekBlocked(): string | null {
  const today = todayDate(), todo = allLighter(today);
  return !planOn(today) ? "Load your training plan first." : !todo.length ? "There are no weights sessions in your plan to make lighter." : todo.map((b) => changeBlocked(b, today)).find(Boolean) || null;
}
/** The next 7 days with lighter weights and a set fewer, for every weights session. */
export function lighterWeek(source: "app" | "chat" = "app"): string[] {
  const no = lighterWeekBlocked();
  if (no) throw new Error(no);
  const today = todayDate(), end = uncut(today)!.endsOn, last = addDays(today, 6) < end ? addDays(today, 6) : end, todo = allLighter(today);
  for (const c of planChanges()) if (c.kind === "adjust_session" && c.from !== c.to && isLive(c, today)) undoChange(c.id);
  return todo.map((b) => changePlan(b, today, last, source));
}
/** Why the plan can't move back by that much, or null. */
export function pushBackBlocked(days: number): string | null {
  const today = todayDate(), p = planOn(today), body = p && pushedBack(p, today, days);
  return body ? changeBlocked(body, today) : "There's nothing to move: today isn't inside your plan.";
}
/** Move the rest of the plan back, to do what you missed again. */
export function pushBack(days: number, source: "app" | "chat" = "app"): string {
  const no = pushBackBlocked(days), today = todayDate();
  if (no) throw new Error(no);
  return changePlan(pushedBack(planOn(today)!, today, days)!, today, null, source);
}
/** Moves still to come (or due today) that you haven't done yet. */
export function moves(today: string): Move[] {
  return planChanges().flatMap((c) => {
    if (c.kind !== "move_session" || !isLive(c, today)) return [];
    const { session, day } = c.payload;
    const done = Array.from(s.workouts.values()).some((w) => w.completed && w.planVersion === planVersion() && w.snapshot?.key === session && (w.date > c.from || (w.date === c.from && (w.completedAt || "") > c.createdAt)));
    return done ? [] : [{ id: c.id, key: session, day }];
  });
}

/** Today's unfinished sessions pick up a plan change. Anything finished, or from an earlier
    day, is left alone. An exercise you've already logged sets for always stays. */
function refreshOpenWorkouts(because: PlanChange) {
  if (!IN_SESSION.includes(because.kind)) return;
  const today = todayDate();
  for (const w of s.workouts.values()) {
    if (w.completed || w.legacy || w.date < today || w.planVersion !== planVersion() || !w.snapshot) continue;
    const plan = planOn(w.date), fresh = plan && snapshotOf(plan, w.snapshot.key, w.date);
    if (!fresh) continue;
    const kept = w.snapshot.items.filter((i) => !fresh.items.some((f) => f.name === i.name) && (i.id.startsWith("extra-") || setsOf(w.key, i.name).length > 0));
    // Keep ids unique: a logged exercise that was swapped out sits next to its replacement, with
    // just the sets you did of it.
    w.snapshot = { ...fresh, items: [...kept.map((i) => (i.id.startsWith("extra-") ? i : { ...i, id: i.id.startsWith("kept-") ? i.id : "kept-" + i.id, sets: setsStarted(w, i.name) })), ...fresh.items] };
    saveWorkout(w);
  }
}

// ---------------- workouts ----------------
export function workout(key: string): Workout | undefined { return s.workouts.get(key); }
export function workoutsNewestFirst(): Workout[] {
  return Array.from(s.workouts.values()).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.completedAt || "") < (b.completedAt || "") ? 1 : -1));
}
/** Has anything actually been recorded in it? (Opening a session doesn't count.) */
export function hasContent(w: Workout): boolean { return w.completed || isExtra(w) || !!w.notes || workoutSets(w.key).some((x) => x.done || x.weight || x.amount || x.note); }
/** Finished sessions. Ones that aren't in today's plan have no key: they count towards the
    week, but not towards any one of the plan's sessions. */
export function finished(): Done[] {
  const first = dayOne();
  return Array.from(s.workouts.values()).filter((w) => w.completed && !w.legacy && w.snapshot && w.date >= first)
    .map((w) => ({ key: w.planVersion === planVersion() ? w.snapshot!.key : "", date: w.date, effort: w.effort }));
}
export function suggestion(date: string): Suggestion | null { const p = planOn(date); return p && suggest(p, finished(), date, moves(date)); }
/** The rest of this week, day by day. */
export function daysAhead(date: string): DayAhead[] { const p = planOn(date); return p ? weekAhead(p, finished(), date, moves(date), s.prefs.restOn === date) : []; }

/** The session of this kind on that day, under whatever name it was first logged: its own
    date may have been corrected since. The unfinished one first. */
function sameDay(planKey: string, date: string): Workout | undefined {
  const xs = Array.from(s.workouts.values()).filter((w) => w.planVersion === planVersion() && w.snapshot?.key === planKey && w.date === date);
  return xs.find((w) => !w.completed) || xs[0];
}
/** A session's own key, e.g. "lower@2027-01-08" (or "…~2" for a second one that day). */
export function sessionKeyFor(planKey: string, date: string): string {
  const have = sameDay(planKey, date);
  if (have && !have.completed) return have.sessionKey!;
  let sk = planKey + "@" + date;
  for (let n = 2; s.workouts.has(planVersion() + "|" + sk); n++) sk = planKey + "@" + date + "~" + n;
  return sk;
}
/** Sessions that aren't in any plan: a game of football, a run, a class with a friend. */
const EXTRA = "extra";
export const isExtra = (w: Workout) => w.planVersion === EXTRA;
export function addExtra(title: string, type: SessionType, date: string): Workout {
  const sk = "x-" + uuid().slice(0, 8) + "@" + date, name = title.trim().slice(0, 60) || "Session";
  const w: Workout = {
    key: EXTRA + "|" + sk, id: uuid(), planVersion: EXTRA, sessionKey: sk, date, completed: false, completedAt: null, notes: "", title: name, type,
    snapshot: { key: EXTRA, name, type, minutes: 0, phase: null, stage: null, items: [] }, minutes: "", effort: null, conditioningFormat: null, legacy: false, inDb: false,
  };
  s.workouts.set(w.key, w); saveWorkout(w);
  return w;
}
/** Add an exercise to this one session, not to the plan. */
export function addToSession(w: Workout, e: Omit<PlanItem, "id">): PlanItem {
  const item = { ...e, id: "extra-" + uuid().slice(0, 6) };
  w.snapshot = { ...w.snapshot!, items: [...w.snapshot!.items, item] };
  saveWorkout(w);
  return item;
}
/** How many sets of it have anything in them, counting any you skipped on the way. */
export function setsStarted(w: Workout, exercise: string): number { return setsOf(w.key, exercise).filter((e) => e.done || e.weight || e.amount || e.note).reduce((n, e) => Math.max(n, e.index + 1), 0); }
/** Put something else in place of an exercise in this one session, or take it out, without
    touching the plan. Sets you've already logged of it stay. Hands back a way to undo it. */
export function swapInSession(w0: Workout, id: string, e: Omit<PlanItem, "id"> | null): () => void {
  const w = keep(w0), before = w.snapshot!.items, put = (items: PlanItem[]) => { w.snapshot = { ...w.snapshot!, items }; saveWorkout(w); };
  put(before.flatMap((i) => (i.id !== id ? [i] : [...(setsStarted(w, i.name) ? [{ ...i, sets: setsStarted(w, i.name) }] : []), ...(e ? [{ ...e, id: "extra-" + uuid().slice(0, 6) }] : [])])));
  return () => put([...before, ...w.snapshot!.items.filter((i) => !before.some((b) => b.id === i.id) && setsStarted(w, i.name) > 0)]);
}
/** The session with that key: the one already started, or a new one that is only shown on
    screen and not saved until you log something in it. */
export function sessionByKey(sk: string): Workout | null {
  const have = s.workouts.get(planVersion() + "|" + sk) || s.workouts.get(EXTRA + "|" + sk);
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
/** Keep a session from its first change onwards. */
function keep(w: Workout): Workout {
  const have = s.workouts.get(w.key);
  if (have) return have;
  s.workouts.set(w.key, w);
  return w;
}

const erasing = new Set<string>();   // sessions you deleted that the database hasn't confirmed yet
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
    if (!isClash(e) || !w.sessionKey) throw e;
    const id = await findId("workouts", { plan_version: w.planVersion, plan_session_key: w.sessionKey });
    if (!id) throw e;
    // It would be deleted moments later, taking this new one with it.
    if (erasing.has(id)) throw new Error("The session you deleted is still being removed. Retry in a moment.");
    w.id = id;
    await upsertOne("workouts", row(), "id");
  }
  w.inDb = true;
}
export const workoutSaveKey = (w: Workout) => "workout:" + w.key;
function label(w: Workout) { return w.title + ", " + dayDate(w.date); }
function saveWorkout(w: Workout, delayMs = 0) {
  save("workout", workoutSaveKey(w), label(w), w, async () => { const now = s.workouts.get(w.key); if (now) await pushWorkout(now); }, delayMs);
}

export function editWorkout(w0: Workout, patch: Partial<Pick<Workout, "notes" | "minutes" | "effort" | "date">>, delayMs = 0) {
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

/** Delete a session and its sets, for good. Only ever called after a confirm. */
export function deleteWorkout(w: Workout) {
  for (const key of queue.keys()) if (key === workoutSaveKey(w) || key.startsWith("set:" + w.key + "|")) forget(key);
  for (const [k, e] of s.sets) if (e.workoutKey === w.key) s.sets.delete(k);
  s.workouts.delete(w.key);
  for (const a of rows("activities")) if (a.workoutId === w.id) putRow("activities", { ...a, workoutId: null, linkBy: "" });
  eraseWorkout({ id: w.id, key: w.key, label: label(w) });
}
function eraseWorkout(x: { id: string; key: string; label: string }) {
  erasing.add(x.id);
  // The database removes the session's sets along with it.
  save("erase", "erase:" + x.id, "Delete " + x.label, x, async () => { await deleteWhere("workouts", { id: x.id }); erasing.delete(x.id); });
}

// ---------------- sets ----------------
export function workoutSets(workoutKey: string): SetEntry[] {
  return Array.from(s.sets.values()).filter((e) => e.workoutKey === workoutKey).sort((a, b) => a.index - b.index);
}
export function setsOf(workoutKey: string, exercise: string): SetEntry[] { return workoutSets(workoutKey).filter((e) => e.exercise === exercise); }
export function setAt(w: Workout, exercise: string, index: number): SetEntry | undefined { return s.sets.get(setKey(w.key, "main", exercise, index)); }
export const setSaveKey = (w: Workout, exercise: string, index: number) => "set:" + setKey(w.key, "main", exercise, index);

export function editSet(w0: Workout, item: PlanItem, index: number, patch: Partial<Pick<SetEntry, "weight" | "amount" | "done" | "effort" | "note">>, delayMs = 0) {
  const w = keep(w0), k = setKey(w.key, "main", item.name, index);
  let e = s.sets.get(k);
  if (!e) {
    e = { id: uuid(), workoutKey: w.key, kind: "main", exercise: item.name, segmentIndex: null, index, weight: "", amount: "", unit: item.unit, done: false, effort: null, note: "" };
    s.sets.set(k, e);
  }
  Object.assign(e, patch);
  saveSet(e, delayMs);
}
/** Delete one set, for good, and move the later ones up so there's no gap. Only ever called
    after a confirm. */
export function deleteSet(w: Workout, exercise: string, index: number) {
  const all = setsOf(w.key, exercise), last = all[all.length - 1];
  if (!last || last.index < index) return;
  const drop = (e: SetEntry | undefined) => { if (e) { s.sets.delete(keyOf(e)); saveSet(e); } };
  for (let i = index; i < last.index; i++) {
    const next = setAt(w, exercise, i + 1), here = setAt(w, exercise, i);
    if (!next) { drop(here); continue; }
    const e: SetEntry = { ...next, id: here?.id || uuid(), index: i };
    s.sets.set(keyOf(e), e);
    saveSet(e);
  }
  drop(last);
  // An exercise that was only there because of its sets goes with the last of them.
  const item = w.snapshot?.items.find((i) => i.name === exercise);
  if (item && /^(kept|extra)-/.test(item.id) && !setsOf(w.key, exercise).length) {
    w.snapshot = { ...w.snapshot!, items: w.snapshot!.items.filter((i) => i !== item) };
    saveWorkout(w);
  }
}
/** Make the database match: write the set if it's there, remove it if you deleted it. */
function saveSet(e: SetEntry, delayMs = 0) {
  const k = keyOf(e), w = s.workouts.get(e.workoutKey)!;
  const held: HeldSet = s.sets.has(k) ? { entry: e, workout: w } : { gone: true, entry: e, workout: w };
  save("set", "set:" + k, label(w) + ", " + e.exercise + " set " + (e.index + 1), held, async () => {
    const now = s.sets.get(k), in_ = s.workouts.get(e.workoutKey);
    if (!in_) return;
    if (now) { await pushSet(in_, now); return; }
    if (!in_.inDb) await pushWorkout(in_);
    await deleteWhere("sets", { workout_id: in_.id, kind: e.kind, exercise: e.exercise, set_index: e.index });
  }, delayMs);
}

async function pushSet(w: Workout, e: SetEntry): Promise<void> {
  const what = e.exercise + " set " + (e.index + 1), unit = e.unit;
  const weight_kg = parseWeight(e.weight, what);   // validation first: bad input fails visibly
  const amount = parseWhole(e.amount, unit, what);
  if (!w.inDb) await pushWorkout(w);
  const write = () => upsertOne("sets", {
    id: e.id, user_id: userId, workout_id: w.id, kind: e.kind, exercise: e.exercise, segment_index: e.segmentIndex, set_index: e.index, weight_kg,
    reps: unit === "seconds" || unit === "metres" ? null : amount, seconds: unit === "seconds" ? amount : null, distance_m: unit === "metres" ? amount : null,
    done: e.done, effort: e.effort, ...(s.level >= 2 ? { note: e.note } : {}),
  }, "id");
  try {
    await write();
  } catch (err) {
    if (isClash(err)) {          // the same set was logged on another device
      const id = await findId("sets", { workout_id: w.id, kind: e.kind, exercise: e.exercise, set_index: e.index });
      if (!id) throw err;
      e.id = id;
    } else if (isOrphan(err)) {  // its session was deleted on another device: what you logged still counts
      await pushWorkout(w);
    } else throw err;
    await write();
  }
}

function logged(e: SetEntry): LoggedSet {
  const n = (t: string) => { const v = Number(t.replace(",", ".")); return t.trim() === "" || !isFinite(v) ? null : v; };
  return { weight: n(e.weight), amount: n(e.amount), effort: e.effort };
}
const sameExercise = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The sets from the last time you did this exercise, before `w`. New plan only: the old
    plan's weights are from a different training level, so they aren't used as targets. */
export function lastTime(exercise: string, w: Workout | null, date: string): { date: string; sets: LoggedSet[]; notes: string[]; planned: PlanItem | null } | null {
  let best: Workout | null = null, bestSets: SetEntry[] = [];
  const easy = (x: Workout | null) => !!x?.snapshot?.ease;   // a lighter day only counts if there's nothing else to go on
  for (const x of s.workouts.values()) {
    if (x.legacy || x.key === w?.key || x.date > date || (best && (easy(x) !== easy(best) ? easy(x) : x.date <= best.date))) continue;
    const done = workoutSets(x.key).filter((e) => e.done && sameExercise(e.exercise, exercise));
    if (done.length) { best = x; bestSets = done; }
  }
  return best && { date: best.date, sets: bestSets.map(logged), notes: bestSets.filter((e) => e.note.trim()).map((e) => e.note.trim()), planned: best.snapshot?.items.find((i) => sameExercise(i.name, exercise)) || null };
}
export function targetFor(item: PlanItem, w: Workout | null, date: string): NextTarget & { last: ReturnType<typeof lastTime> } {
  const last = lastTime(item.name, w, date);
  return { ...nextTarget(item, last?.sets || null, w?.snapshot?.ease, last?.planned, item.load === "added" ? bodyweightOn(date) : null), last };
}
const counts = (w: Workout, e: SetEntry) => (w.legacy ? w.completed || !!e.weight || !!e.amount : e.done);
export function loggedSets(w: Workout, exercise: string): LoggedSet[] { return setsOf(w.key, exercise).filter((e) => w.legacy || e.done).map(logged); }
/** Every exercise done in a session, in order. */
export function exercisesIn(w: Workout): string[] { return Array.from(new Set(workoutSets(w.key).filter((e) => w.legacy || e.done).map((e) => e.exercise))); }
export function loadOf(w: Workout, exercise: string): Load { return w.snapshot?.items.find((i) => i.name === exercise)?.load || (/pull-?up/i.test(exercise) ? "added" : "kg"); }

/** One day of an exercise. `easy` = a lighter day, `old` = from the old 40-week programme. */
export interface SeriesDay { date: string; sets: LoggedSet[]; easy: boolean; old: boolean }
export interface Series { name: string; load: Load; unit: Unit; days: SeriesDay[] }
/** Every exercise's sets by day, old plan included, most recently trained first. */
export function exerciseSeries(): Series[] {
  if (series?.tick === getTick()) return series.all;
  const all = new Map<string, Series & { byDay: Map<string, SeriesDay> }>();
  for (const w of workoutsNewestFirst()) {
    for (const e of workoutSets(w.key)) {
      if (!counts(w, e) || (!e.weight && !e.amount) || (w.legacy && !w.completed)) continue;
      const k = e.exercise.toLowerCase(), easy = !!w.snapshot?.ease;
      const x = all.get(k) || { name: e.exercise, load: loadOf(w, e.exercise), unit: e.unit, days: [], byDay: new Map() };
      const day = x.byDay.get(w.date);
      x.byDay.set(w.date, { date: w.date, sets: (day?.sets || []).concat(logged(e)), easy: easy && day?.easy !== false, old: w.legacy && day?.old !== false });
      all.set(k, x);
    }
  }
  series = { tick: getTick(), all: Array.from(all.values(), ({ byDay, ...x }) => ({ ...x, days: Array.from(byDay.values()).sort((a, b) => (a.date < b.date ? -1 : 1)) })) };
  return series.all;
}
let series: { tick: number; all: Series[] } | null = null;

/** What logging from the chat changed, so it can be taken back exactly. */
type Told = Pick<Workout, "minutes" | "effort" | "notes" | "completed" | "completedAt">;
export interface LoggedUndo { key: string; made: boolean; sets: { exercise: string; index: number; was: Partial<SetEntry> | null }[]; before: Told; after: Told }
const told = ({ minutes, effort, notes, completed, completedAt }: Workout): Told => ({ minutes, effort, notes, completed, completedAt });
/** Put a workout described in the chat into the right session, or into one of its own if it
    isn't in the plan. Fills the first sets that aren't done yet, so nothing already logged is
    overwritten. */
export function logFromChat(a: Extract<ChatAction, { type: "log_workout" }>): LoggedUndo {
  const other = a.session === "other", had = other ? workoutsNewestFirst().find((x) => isExtra(x) && x.date === a.date && !x.completed && x.title.toLowerCase() === a.title?.trim().toLowerCase()) : undefined;
  const w0 = other ? had || addExtra(a.title || "Session", a.kind || "weights", a.date) : sameDay(a.session, a.date) || sessionByKey(sessionKeyFor(a.session, a.date));
  if (!w0) throw new Error("That session isn't in your plan.");
  const made = other ? !had : !s.workouts.has(w0.key), w = keep(w0), before = told(w), sets: LoggedUndo["sets"] = [];
  for (const x of a.exercises) {
    let item = w.snapshot!.items.find((i) => sameExercise(i.name, x.name));
    if (!item) {
      const metric = x.sets.some((q) => q.seconds != null && q.reps == null) ? "seconds" : "reps";
      item = { id: "extra-" + uuid().slice(0, 6), name: x.name.trim().slice(0, 80), sets: x.sets.length, min: null, max: null, unit: metric, load: x.sets.some((q) => q.weight_kg) ? "kg" : "none", inc: 0 };
      w.snapshot = { ...w.snapshot!, items: [...w.snapshot!.items, item] };
    }
    let i = 0;
    for (const q of x.sets) {
      while (setAt(w, item.name, i)?.done) i++;
      const amount = item.unit === "seconds" ? q.seconds ?? q.reps : q.reps ?? q.seconds, was = setAt(w, item.name, i);
      sets.push({ exercise: item.name, index: i, was: was ? { weight: was.weight, amount: was.amount, done: was.done, effort: was.effort } : null });
      editSet(w, item, i, { weight: q.weight_kg == null ? "" : String(q.weight_kg), amount: amount == null ? "" : String(amount), done: true, effort: q.effort });
    }
  }
  if (a.minutes != null) w.minutes = String(a.minutes);
  if (a.effort) w.effort = a.effort;
  if (a.notes.trim()) w.notes = w.notes.trim() ? w.notes.trim() + "\n" + a.notes.trim() : a.notes.trim();
  if (a.finished && !w.completed) { w.completed = true; w.completedAt = new Date().toISOString(); }
  saveWorkout(w);
  return { key: w.key, made, sets, before, after: told(w) };
}
/** Take that back: the sets it added go, and anything it changed goes back to what it was,
    unless you've changed it again since. A session that only exists because of it goes too. */
export function undoLogged(u: LoggedUndo) {
  const w = s.workouts.get(u.key);
  if (!w) return;
  const untouched = workoutSets(w.key).every((e) => u.sets.some((x) => x.exercise === e.exercise && x.index === e.index)) && JSON.stringify(told(w)) === JSON.stringify(u.after);
  if (u.made && untouched) { deleteWorkout(w); return; }
  for (const x of [...u.sets].reverse()) {
    const e = setAt(w, x.exercise, x.index), item = w.snapshot?.items.find((i) => i.name === x.exercise);
    if (e && x.was && item) editSet(w, item, x.index, x.was); else if (e) deleteSet(w, x.exercise, x.index);
  }
  const back: Partial<Told> = {};
  for (const k of ["minutes", "effort", "notes", "completed", "completedAt"] as const) if (w[k] === u.after[k]) (back as Record<string, unknown>)[k] = u.before[k];
  Object.assign(w, back);
  saveWorkout(w);
}

// ---------------- check-in results ----------------
/** Newest first, from day one on. `all` = the ones from before it too. */
export function checkResults(kind?: CheckKind, all = false): CheckResult[] {
  const first = all ? "" : dayOne();
  return s.checks.filter((c) => (!kind || c.kind === kind) && c.date >= first).sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
}
export const checkSaveKey = (id: string) => "check:" + id;
export function addCheckResult(kind: CheckKind, date: string, result: Record<string, number>, note: string): string {
  const c: CheckResult = { id: uuid(), kind, date, result, note: note.trim(), createdAt: new Date().toISOString() };
  s.checks = s.checks.concat(c);
  saveCheck(c);
  return c.id;
}
export function deleteCheckResult(c: CheckResult) { s.checks = s.checks.filter((x) => x.id !== c.id); saveCheck(c); }
function saveCheck(c: CheckResult) {
  const there = () => s.checks.find((x) => x.id === c.id);
  save("check", checkSaveKey(c.id), CHECKS[c.kind].name + ", " + dayDate(c.date), there() ? c : { ...c, gone: true }, async () => {
    if (there()) await upsertOne("check_ins", { id: c.id, user_id: userId, kind: c.kind, measured_on: c.date, result: c.result, note: c.note, created_at: c.createdAt }, "id");
    else await deleteWhere("check_ins", { id: c.id });
  });
}

// ---------------- food, saved meals, photos, Garmin ----------------
/** Everything of one kind, in no particular order. */
export function rows<K extends RowKind>(kind: K): RowTypes[K][] { return Array.from(s.rows[kind].values()) as RowTypes[K][]; }
export function row<K extends RowKind>(kind: K, id: string): RowTypes[K] | undefined { return s.rows[kind].get(id) as RowTypes[K] | undefined; }
export const rowSaveKey = (kind: RowKind, id: string) => "row:" + kind + ":" + id;
/** What a new item needs on top of its own details. */
export const fresh = () => ({ id: uuid(), createdAt: new Date().toISOString() });
/** Add it, or replace the one with the same id. */
export function putRow<K extends RowKind>(kind: K, item: RowTypes[K], delayMs = 0) {
  (s.rows[kind] as Map<string, RowTypes[K]>).set(item.id, item);
  saveRow(kind, item, delayMs);
}
/** Delete it, for good. */
export function dropRow<K extends RowKind>(kind: K, item: RowTypes[K]) { s.rows[kind].delete(item.id); saveRow(kind, item); }
function saveRow<K extends RowKind>(kind: K, item: RowTypes[K], delayMs = 0) {
  const now = () => row(kind, item.id);
  save("row", rowSaveKey(kind, item.id), (now() ? "" : "Delete ") + ROWS[kind].label(item), now() ? { t: kind, item: now() } : { t: kind, item, gone: true }, async () => {
    const x = now();
    if (x && kind === "activities") await readyToLink(x as RowTypes["activities"]);
    if (x) await upsertOne(ROWS[kind].table, toRow(kind, x, userId), "id");
    else await deleteWhere(ROWS[kind].table, { id: item.id });
  }, delayMs);
}
/** An activity can only point at a session the database already has. */
async function readyToLink(a: RowTypes["activities"]) {
  const w = a.workoutId ? Array.from(s.workouts.values()).find((x) => x.id === a.workoutId) : undefined;
  if (w && !w.inDb) { await pushWorkout(w); a.workoutId = w.id; }
}
/** Write a lot at once (an import, a Garmin sync). Needs signal: nothing changes on screen
    until the database has confirmed every one. `leave` names columns to keep as the database
    has them. */
export async function putMany<K extends RowKind>(kind: K, items: RowTypes[K][], onConflict = "id", leave: string[] = []): Promise<void> {
  const who = userId;
  const saved = await upsertMany(ROWS[kind].table, items.map((x) => { const r = toRow(kind, x, who); for (const k of [...(onConflict === "id" ? [] : ["id", "created_at"]), ...leave]) delete r[k]; return r; }), onConflict);
  if (userId !== who) return;
  const waiting = new Set(queue.unsaved());
  for (const r of saved) {
    const x = toItem(kind, r), mine = kind === "activities" && waiting.has(rowSaveKey(kind, x.id)) ? row("activities", x.id) : undefined;
    (s.rows[kind] as Map<string, unknown>).set(x.id, mine ? { ...x, workoutId: mine.workoutId, linkBy: mine.linkBy } : x);   // a link you've just changed isn't lost
  }
  version++; copySoon(); emit();
}

// ---------------- notes for the coach ----------------
export function coachNotes(): string { return s.coachNotes; }
export function setCoachNotes(text: string, delayMs = 0) {
  s.coachNotes = text;
  save("notes", "coach-notes", "About you", text, async () => { await upsertOne("user_settings", { user_id: userId, coach_notes: s.coachNotes }, "user_id"); }, delayMs);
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
  saveBest(e);
}
function saveBest(e: OneRepMaxEntry) {
  save("best", "1rm:" + e.id, LIFTS.find((l) => l.key === e.lift)!.name + " best " + e.kg + " kg", e, async () => {
    await upsertOne("one_rep_maxes", { id: e.id, user_id: userId, lift: e.lift, kg: e.kg, source: e.source, recorded_at: e.recordedAt }, "id");
  });
}

// ---------------- bodyweight ----------------
export function bodyweightEntries(): BodyweightEntry[] {
  return Array.from(s.bodyweight.values()).sort((a, b) => (a.measuredOn < b.measuredOn ? 1 : -1));
}
/** Newest first, from day one on. `all` = the ones from before it too. */
export function weighIns(all = false): WeighIn[] {
  const first = all ? "" : dayOne();
  return bodyweightEntries().map((b) => ({ date: b.measuredOn, kg: Number(b.weight.replace(",", ".")) })).filter((b) => isFinite(b.kg) && b.kg > 0 && b.date >= first);
}
/** What you weighed around then: the last weigh-in up to that day, or the first after it. */
export function bodyweightOn(date: string): number | null { const w = weighIns(true); return (w.find((x) => x.date <= date) || w[w.length - 1])?.kg ?? null; }
export function bodyweightSaveKey(date: string) { return "bw:" + date; }
export function logBodyweight(date: string, text: string) {
  s.bodyweight.set(date, { id: s.bodyweight.get(date)?.id || null, measuredOn: date, weight: text });
  saveWeight(date);
}
/** A lot of weigh-ins from a file. Needs signal, and never replaces one you already have. */
export async function addWeighIns(list: WeighIn[]): Promise<number> {
  if (s.partial) throw new Error("Your older weigh-ins haven't loaded yet. Try again in a moment.");
  const who = userId, add = list.filter((x) => !s.bodyweight.has(x.date) && x.kg > 0 && x.kg < 500);
  const saved = await upsertMany("bodyweight", add.map((x) => ({ user_id: who, measured_on: x.date, weight_kg: x.kg })), "user_id,measured_on");
  if (userId === who) for (const r of saved) s.bodyweight.set(String(r.measured_on), { id: String(r.id), measuredOn: String(r.measured_on), weight: numText(r.weight_kg) });
  version++; copySoon(); emit();
  return saved.length;
}
export function deleteBodyweight(date: string) { s.bodyweight.delete(date); saveWeight(date); }
function saveWeight(date: string) {
  const now = s.bodyweight.get(date);
  save("weight", bodyweightSaveKey(date), "Weight for " + dayDate(date), now || { gone: true, measuredOn: date }, async () => {
    const e = s.bodyweight.get(date);
    if (!e) { await deleteWhere("bodyweight", { measured_on: date }); return; }
    const kg = parseWeight(e.weight, "bodyweight");
    if (kg == null || kg <= 0 || kg >= 500) throw new Error("Enter your bodyweight in kg.");
    const saved = await upsertOne("bodyweight", { user_id: userId, measured_on: date, weight_kg: kg }, "user_id,measured_on");
    e.id = String(saved.id);
  });
}

// ---------------- chat ----------------
export function chatMessages(): ChatMessage[] { return s.chat; }
export function saveChatMessage(m: ChatMessage) {
  if (!s.chat.includes(m)) s.chat = s.chat.filter((x) => x.id !== m.id).concat(m);
  save("chat", "chat:" + m.id, m.role === "user" ? "Your message" : "Coach's reply", m, async () => {
    await upsertOne("chat_messages", { id: m.id, user_id: userId, role: m.role, content: m.text, actions: m.actions, created_at: m.createdAt }, "id");
  });
}
export function newChatMessage(role: ChatMessage["role"], text: string, actions: ChatAction[] = []): ChatMessage {
  return { id: uuid(), role, text, actions, createdAt: new Date().toISOString() };
}

// ---------------- starting fresh ----------------
/* Erasing practice data. Unlike everything else this isn't queued: it needs signal, happens
   while you watch, and what's on screen is then read again from the database. `on` = ticked
   unless you say otherwise. */
export interface Clear { id: string; name: string; one: string; many: string; on: boolean; days: () => string[]; go: (upTo: string) => Promise<void> }
/** The last moment of that day where you are, for things that carry a time. */
const endOf = (day: string) => new Date(day + "T23:59:59.999").toISOString();
const inLevel = (n: number, c: Clear) => (s.level >= n ? [c] : []);
export function clearable(): Clear[] {
  const ws = Array.from(s.workouts.values()), rowDays = (k: RowKind) => rows(k).map((x) => (ROWS[k].day as ((y: unknown) => string) | undefined)?.(x) || localDay(x.createdAt));
  return [
    { id: "sessions", name: "Training sessions", one: "session", many: "sessions", on: true, days: () => ws.filter((w) => !w.legacy).map((w) => w.date), go: (d: string) => deleteUpTo("workouts", "performed_on", d, { not: { plan_version: LEGACY_VERSION } }) },
    { id: "weight", name: "Weigh-ins", one: "weigh-in", many: "weigh-ins", on: true, days: () => bodyweightEntries().map((b) => b.measuredOn), go: (d: string) => deleteUpTo("bodyweight", "measured_on", d) },
    ...inLevel(3, { id: "food", name: "Food diary", one: "food entry", many: "food entries", on: true, days: () => rowDays("food"), go: (d) => deleteUpTo("food_entries", "eaten_on", d) }),
    ...inLevel(2, { id: "results", name: "Body scans and tests", one: "scan or test", many: "scans and tests", on: true, days: () => s.checks.map((c) => c.date), go: (d) => deleteUpTo("check_ins", "measured_on", d) }),
    ...inLevel(3, { id: "photos", name: "Progress photos", one: "photo", many: "photos", on: false, days: () => rowDays("photos"), go: async (d) => {
      await removeFiles(userId, rows("photos").filter((p) => p.date <= d).map((p) => p.path));   // the pictures first, so none is left behind without its row
      await deleteUpTo("progress_photos", "taken_on", d);
      forgetPictures();
    } }),
    { id: "best", name: "Best lifts you typed in", one: "best lift", many: "best lifts", on: false, days: () => s.oneRepMaxes.map((b) => localDay(b.recordedAt)), go: (d: string) => deleteUpTo("one_rep_maxes", "recorded_at", endOf(d)) },
    ...inLevel(1, { id: "chat", name: "Coach chat", one: "coach message", many: "coach messages", on: true, days: () => s.chat.map((m) => localDay(m.createdAt)), go: (d) => deleteUpTo("chat_messages", "created_at", endOf(d)) }),
    ...inLevel(1, { id: "plans", name: "Old plan", one: "plan", many: "plans", on: true, days: () => s.plans.map((p) => p.plan.startsOn), go: (d) => deleteUpTo("plans", "starts_on", d) }),   // its changes go with it
    ...inLevel(3, { id: "foods", name: "Your saved foods", one: "saved food", many: "saved foods", on: false, days: () => rowDays("foods"), go: (d) => deleteUpTo("foods", "created_at", endOf(d)) }),
    ...inLevel(3, { id: "meals", name: "Your saved meals", one: "saved meal", many: "saved meals", on: false, days: () => rowDays("meals"), go: (d) => deleteUpTo("saved_meals", "created_at", endOf(d)) }),
    ...inLevel(3, { id: "garmin", name: "Garmin days and activities", one: "Garmin day or activity", many: "Garmin days and activities", on: false, days: () => [...rowDays("days"), ...rowDays("activities")], go: async (d) => { await deleteUpTo("garmin_activities", "day", d); await deleteUpTo("garmin_days", "day", d); } }),
    ...inLevel(1, { id: "changes", name: "Changes to your plans", one: "plan change", many: "plan changes", on: false, days: () => s.changes.map((c) => localDay(c.createdAt)), go: (d) => deleteUpTo("plan_changes", "created_at", endOf(d)) }),
    { id: "old", name: "Old 40-week programme", one: "old session", many: "old sessions", on: false, days: () => ws.filter((w) => w.legacy).map((w) => w.date), go: (d: string) => deleteUpTo("workouts", "performed_on", d, { only: { plan_version: LEGACY_VERSION } }) },
  ];
}
/** The plan you were on when you erased it, as it stood. Only kept while the app's open, so you can
    start it again from another day. */
let aside: Plan | null = null;
export const planAside = () => aside;
/** Delete those kinds of thing, up to and including that day. Only ever called after a confirm
    that names them. Stops at the first problem and says what had already gone. */
export async function clearData(ids: string[], upTo: string): Promise<void> {
  if (s.partial) throw new Error("Your older data hasn't loaded yet. Try again in a moment.");
  if (queue.unsavedCount() || queue.busy()) throw new Error("Some entries haven't been saved yet. Wait until the top of the screen says Saved.");
  const gone: string[] = [], mine = ids.includes("plans") && s.plan && s.plan.startsOn <= upTo ? uncut(todayDate()) : null;
  try {
    for (const c of clearable()) if (ids.includes(c.id)) { version++; await c.go(upTo); gone.push(c.name.toLowerCase()); }
  } catch (e) {
    void refresh();
    throw new Error(friendlyError(e) + (gone.length ? " Erased so far: " + gone.join(", ") + "." : " Nothing was erased."));
  }
  version++;
  if (mine) aside = mine;
  if (!(await refresh())) throw new Error("It's all erased, but the screen couldn't reload. Close the app and open it again.");
}
