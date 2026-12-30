/* garmin.ts — fetching your Garmin figures (through our own server) and working out which
   session each activity belongs to.

   Once it's been set up it fetches by itself when you open the app, if it's been 3 hours. It
   goes back 7 days past the last time, because Garmin corrects recent days. What comes back is
   saved in your database, so everything still works with no signal. */
import { callServer, type Answer } from "./server";
import * as Store from "./store";
import type { GarminActivity, GarminDay } from "./tables";
import { addDays, dayDate, daysBetween, longDate, todayDate } from "../lib/dates";
import { fit, groupOf, minutesOf, pair, sessionType, typeName, type ActivityFigures, type DayFigures, type Trained } from "../lib/watch";

export type GarminStatus = { state: "unknown" | "checking" | "off" | "ready" } | { state: "problem"; code: string; message: string };
let status: GarminStatus = { state: "unknown" }, busy = "", missed: string[] = [], who = "", lastTry = 0;
let tick = 0;
const listeners = new Set<() => void>();
function emit() { tick++; listeners.forEach((l) => l()); }
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getTick = () => tick;
export const getStatus = () => status;
/** What it's doing right now, in words, or "". */
export const working = () => busy;
/** Parts that didn't come through the last time: "sleep", "hrv"… */
export const lastMissed = () => missed;

const HOURS = 3600000;
const localDay = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? null : d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
/** Has it ever worked on this account? */
export const isOn = () => !!Store.prefs().garmin.lastSyncAt;
export function lastSync(): { at: number; day: string } | null {
  const iso = Store.prefs().garmin.lastSyncAt, day = iso && localDay(iso);
  return day ? { at: Date.parse(iso!), day } : null;
}
/** Days until the key runs out (negative = it has), if we know. */
export function keyDaysLeft(today: string): number | null { const d = Store.prefs().garmin.keyEnds; return d ? daysBetween(today, d) : null; }
export function setKeyEnds(day: string | null) { Store.setPrefs({ garmin: { ...Store.prefs().garmin, keyEnds: day } }); }

class NoGo extends Error { constructor(readonly code: string, message: string) { super(message); } }
function note(e: unknown) {
  const code = e instanceof NoGo ? e.code : "offline";
  status = code === "not_configured" ? { state: "off" } : { state: "problem", code, message: (e as Error).message };
}
async function call<T>(method: "GET" | "POST", body?: unknown): Promise<T & Answer & { keyEnds?: string | null }> {
  const { ok, json } = await callServer<T & { keyEnds?: string | null }>("/api/garmin", method, body, "Garmin");
  if (!json) throw new NoGo("not_configured", "Garmin isn't set up yet.");
  if (!ok) throw new NoGo(json.code || "broken", json.message || "Garmin didn't answer. Try again in a few minutes.");
  const ends = json.keyEnds && localDay(json.keyEnds);
  if (ends && ends !== Store.prefs().garmin.keyEnds) setKeyEnds(ends);   // Garmin itself says so
  return json;
}

/** Is the key set, and does Garmin let our server in? */
export async function check(): Promise<void> {
  status = { state: "checking" }; emit();
  try { await call("GET"); status = { state: "ready" }; } catch (e) { note(e); }
  emit();
}

/** The same figures, whatever order they're listed in. */
const same = (a: Record<string, unknown>, b: Record<string, unknown>) => { const flat = (o: Record<string, unknown>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]])); return flat(a) === flat(b); };
interface Sent { days: { date: string; data: Record<string, unknown> }[]; activities: { garminId: string; date: string; data: Record<string, unknown> }[]; missing: string[] }
/** Fetch some days (31 at most) and save whatever is new or different. */
async function fetchPiece(from: string, to: string): Promise<string[]> {
  const got = await call<Sent>("POST", { from, to });
  if (Store.getUserId() !== who) throw new NoGo("signed_out", "Signed out.");
  const days = new Map(Store.rows("days").map((d) => [d.date, d])), acts = new Map(Store.rows("activities").map((a) => [a.garminId, a]));
  const newDays = got.days.flatMap((d): GarminDay[] => {
    // If part of it didn't come through, keep what we already had for that part.
    const was = days.get(d.date), data = got.missing.length ? { ...was?.data, ...d.data } : d.data;
    return was && same(was.data, data) ? [] : [{ ...Store.fresh(), date: d.date, data }];
  });
  const newActs = got.activities.flatMap((a): GarminActivity[] => { const was = acts.get(a.garminId); return was && was.date === a.date && same(was.data, a.data) ? [] : [{ ...Store.fresh(), ...a, workoutId: null, linkBy: "" }]; });
  if (newDays.length) await Store.putMany("days", newDays, "user_id,day");
  if (newActs.length) await Store.putMany("activities", newActs, "user_id,garmin_id", ["workout_id", "link_by"]);   // links you've set stay as they are
  return got.missing;
}
/** Fetch from one day to another, newest first, a month at a time. */
async function fetchSpan(from: string, to: string) {
  const out = new Set<string>();
  for (let end = to; end >= from; end = addDays(end, -31)) {
    const start = addDays(end, -30) > from ? addDays(end, -30) : from;
    busy = "Fetching " + (start === end ? longDate(end) : dayDate(start) + " to " + dayDate(end)); emit();
    for (const m of await fetchPiece(start, end)) out.add(m);
  }
  missed = [...out];
}
const FIRST_DAYS = 30, OVERLAP = 7, MORE_DAYS = 92;
/** Moves on when the app starts asking for something new, so the last month is fetched once more to
    fill it in. 2 = VO2 max. */
const KINDS = 2;

/** Fetch what's new. The first time, that's the last 30 days. Days you've erased aren't fetched
    again, unless you ask for older ones. */
export async function sync(): Promise<boolean> {
  if (busy || Store.isPartial() || Store.needsStage2()) return false;
  who = Store.getUserId(); lastTry = Date.now(); busy = "Asking Garmin"; emit();
  const today = todayDate(), last = lastSync(), have = Store.prefs().garmin.kinds >= KINDS;
  let ok = false;
  try {
    const month = addDays(today, 1 - FIRST_DAYS), week = last ? addDays(last.day, -OVERLAP) : month;
    const from = [!have && month < week ? month : week, addDays(today, -365), Store.prefs().garmin.from || ""].reduce((a, b) => (b > a ? b : a));
    await fetchSpan(from < today ? from : today, today);
    Store.setPrefs({ garmin: { ...Store.prefs().garmin, lastSyncAt: new Date().toISOString(), ...(missed.includes("vo2") ? {} : { kinds: KINDS }) } });
    status = { state: "ready" }; ok = true;
  } catch (e) { if (!(e instanceof NoGo && e.code === "signed_out")) note(e); }
  busy = ""; emit();
  return ok;
}
/** The first day we have anything for. */
export function earliest(): string | null { return [...Store.rows("days"), ...Store.rows("activities")].reduce<string | null>((m, d) => (!m || d.date < m ? d.date : m), null); }
/** Go back another 3 months. */
export async function fetchOlder(): Promise<boolean> {
  if (busy || Store.isPartial()) return false;
  who = Store.getUserId(); busy = "Asking Garmin"; emit();
  const to = addDays(earliest() || todayDate(), -1), had = Store.rows("days").length + Store.rows("activities").length;
  let ok = false;
  try { await fetchSpan(addDays(to, 1 - MORE_DAYS), to); status = { state: "ready" }; ok = Store.rows("days").length + Store.rows("activities").length > had; } catch (e) { note(e); }
  busy = ""; emit();
  return ok;
}

/** Called whenever something changes or the app comes back on screen. Cheap when there's nothing to do. */
export function autoSync() {
  if (Store.getUserId() !== who) { who = Store.getUserId(); status = { state: "unknown" }; missed = []; lastTry = 0; }
  if (busy || Store.getPhase() !== "ready" || Store.isPartial() || Store.needsStage2() || navigator.onLine === false || document.visibilityState !== "visible") return;
  const last = lastSync();
  // After a problem, leave it an hour: Garmin limits how often it can be asked.
  if (!last || Date.now() - last.at < 3 * HOURS || Date.now() - lastTry < (status.state === "problem" ? 1 : 0.25) * HOURS) return;
  void sync();
}

// ---------------- the figures ----------------
export const dayFigures = (d: GarminDay) => d.data as DayFigures;
export const figures = (a: GarminActivity) => a.data as unknown as ActivityFigures;
let byDay: { tick: number; days: Map<string, DayFigures> } | null = null;
/** Garmin's figures for that day, if there are any. */
export function dayOn(date: string): DayFigures | undefined {
  if (byDay?.tick !== Store.getTick()) byDay = { tick: Store.getTick(), days: new Map(Store.rows("days").map((d) => [d.date, dayFigures(d)])) };
  return byDay.days.get(date);
}

let fitness: { tick: number; on: Map<string, number> } | null = null;
/** VO2 max that day: Garmin's daily figure, or the one that came with an activity. Most days have
    neither, because the watch only works one out after certain walks and runs. */
export function vo2On(date: string): number | null {
  if (fitness?.tick !== Store.getTick()) {
    const on = new Map<string, number>();
    for (const a of Store.rows("activities")) { const v = figures(a).vo2max; if (v) on.set(a.date, Math.max(v, on.get(a.date) || 0)); }
    for (const d of Store.rows("days")) { const v = dayFigures(d).vo2; if (v) on.set(d.date, v); }
    fitness = { tick: Store.getTick(), on };
  }
  return fitness.on.get(date) ?? null;
}

// ---------------- which session each activity belongs to ----------------
/* Worked out each time rather than stored, so it's right whichever arrives first: the session
   or the activity. Only a link you set (or took off) yourself is stored. */
let made: { tick: number; of: Map<string, Store.Workout>; to: Map<string, GarminActivity[]> } | null = null;
function links() {
  if (made?.tick === Store.getTick()) return made;
  const of = new Map<string, Store.Workout>(), to = new Map<string, GarminActivity[]>(), days = new Map<string, GarminActivity[]>();
  for (const a of Store.rows("activities")) days.set(a.date, (days.get(a.date) || []).concat(a));
  const all = days.size ? Store.workoutsNewestFirst().filter((w) => !w.legacy) : [], byId = new Map(all.map((w) => [w.id, w]));
  const sameDay = new Map<string, Store.Workout[]>();
  for (const w of all) if (days.has(w.date) && Store.hasContent(w)) sameDay.set(w.date, (sameDay.get(w.date) || []).concat(w));
  const join = (a: GarminActivity, w: Store.Workout | undefined) => { if (w) { of.set(a.id, w); to.set(w.id, (to.get(w.id) || []).concat(a)); } };
  for (const [day, acts] of days) {
    const trained: Trained[] = (sameDay.get(day) || []).map((w) => ({ id: w.id, type: w.type, name: w.title, end: w.completedAt && localDay(w.completedAt) === day ? new Date(w.completedAt).toTimeString().slice(0, 5) : null }));
    const mine = acts.filter((a) => a.linkBy === "me"), hand = mine.filter((a) => a.workoutId).map((a) => a.workoutId!);
    for (const a of mine) if (a.workoutId) join(a, byId.get(a.workoutId));   // a session you chose can be on another day
    const found = pair(acts.filter((a) => a.linkBy !== "me").map((a) => ({ id: a.id, type: figures(a).type, start: figures(a).start, seconds: figures(a).seconds })), trained.filter((t) => !hand.includes(t.id)));
    for (const a of acts) join(a, byId.get(found.get(a.id) || ""));
  }
  return (made = { tick: Store.getTick(), of, to });
}
export const workoutFor = (a: GarminActivity) => links().of.get(a.id);
export const activitiesFor = (w: Store.Workout) => links().to.get(w.id) || [];
/** How long a session took: what you typed, or what the watch says. */
export function minutesFor(w: Store.Workout): { n: number; watch: boolean } | null {
  const typed = Number(w.minutes);
  if (w.minutes.trim() && isFinite(typed)) return { n: typed, watch: false };
  const n = activitiesFor(w).reduce((s, a) => s + minutesOf(figures(a)), 0);
  return n ? { n, watch: true } : null;
}

export function activities(): GarminActivity[] {
  return Store.rows("activities").sort((a, b) => ((a.date + (figures(a).start || "")) < (b.date + (figures(b).start || "")) ? 1 : -1));
}
/** Link it to a session, or to none (and don't ask again). */
export function link(a: GarminActivity, w: Store.Workout | null) { Store.putRow("activities", { ...a, workoutId: w?.id || null, linkBy: "me" }); }
export function workItOut(a: GarminActivity) { Store.putRow("activities", { ...a, workoutId: null, linkBy: "" }); }
/** Sessions it could belong to: that day's first, best fit first. */
export function couldBe(a: GarminActivity): Store.Workout[] {
  return Store.workoutsNewestFirst().filter((w) => !w.legacy && w.snapshot && Math.abs(daysBetween(w.date, a.date)) <= 1 && Store.hasContent(w))
    .map((w) => ({ w, f: fit(figures(a).type, { type: w.type, name: w.title }) + (w.date === a.date ? 10 : 0) })).sort((x, y) => y.f - x.f).map((x) => x.w);
}
/** Sessions in the plan that this could tick off, best fit first. */
export function planSessionsFor(a: GarminActivity) {
  const plan = Store.planOn(a.date), today = todayDate();
  if (!plan || a.date > today || a.date < plan.startsOn || a.date > plan.endsOn) return [];
  return plan.sessions.map((s) => ({ s, f: fit(figures(a).type, s) })).filter((x) => x.f > 1).sort((x, y) => y.f - x.f).map((x) => x.s);
}
/** Turn an activity into a finished session: one from the plan, or one of its own. */
export function logAs(a: GarminActivity, planKey: string | null): Store.Workout {
  const f = figures(a), w = planKey ? Store.sessionByKey(Store.sessionKeyFor(planKey, a.date)) : Store.addExtra(typeName(f.type), sessionType(f.type), a.date);
  if (!w) throw new Error("That session isn't in your plan.");
  Store.editWorkout(w, { minutes: w.minutes || String(minutesOf(f) || "") });
  Store.setFinished(w, true);
  link(a, w);
  return w;
}
/** Things the watch recorded today or yesterday that aren't in your history. Short walks and
    anything under 10 minutes are left alone. */
export function unlogged(today: string): GarminActivity[] {
  const first = Store.dayOne(today);
  return activities().filter((a) => a.date >= addDays(today, -1) && a.date >= first && a.date <= today && a.linkBy !== "me" && minutesOf(figures(a)) >= 10 && groupOf(figures(a).type) !== "walk" && !/breath|meditat|nap/.test(figures(a).type) && !workoutFor(a));
}
