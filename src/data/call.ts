/* call.ts — gathers what the coach's call goes by (the rules are in lib/call.ts), and the figures
   on Today's tiles, so the two always agree. */
import * as Garmin from "./garmin";
import * as Store from "./store";
import { metric, sessionsIn, sleepOn, usual, weightIn } from "./figures";
import { callFor, signsOf, type Call, type CallFacts } from "../lib/call";
import { pressureLevel } from "../lib/checkins";
import { addDays, daysBetween, relativeDate, todayDate } from "../lib/dates";
import { goalWeight, weekOf } from "../lib/plan";
import { soundsSore } from "../lib/review";

/** Last night against your usual, from the watch or typed in. Anything missing is null. */
export function lastNight(today: string) {
  const g = Garmin.dayOn(today), u = (id: string) => usual(metric(id), today);
  return { sleep: sleepOn(today), sleepUsual: u("sleep"), hr: g?.hr_rest ?? null, hrUsual: u("hr"), hrv: g?.hrv ?? null, hrvUsual: u("hrv"), hrvStatus: g?.hrv_status };
}
/** A hard day: weights or a class that you didn't rate easy or make lighter, or anything that was a grind. */
const wasHard = (w: Store.Workout) => !w.snapshot?.ease && (w.effort === "grind" || ((w.type === "weights" || w.type === "class") && w.effort !== "easy"));
export function runOf(today: string, count: (ws: Store.Workout[]) => boolean): number {
  let n = 0;
  for (let d = addDays(today, -1); n < 30 && count(sessionsIn(d, d)); d = addDays(d, -1)) n++;
  return n;
}
/** What you wrote about pain in the last three days. */
export function soreSince(from: string, to: string) {
  const w = Store.workoutsNewestFirst().find((x) => !x.legacy && x.date >= from && x.date <= to && [x.notes, ...Store.workoutSets(x.key).map((e) => e.note)].some(soundsSore));
  return w ? { title: w.title, when: relativeDate(w.date, to) } : null;
}
export function weekSoFar(today: string): { done: number; target: number; floor: number } | null {
  const plan = Store.planOn(today), w = plan && weekOf(plan, today);
  return w ? { done: sessionsIn(w.first, w.to).length, target: w.target, floor: w.floor } : null;
}
export function callFacts(today = todayDate()): CallFacts {
  const plan = Store.planOn(today), sg = Store.suggestion(today), next = plan?.sessions.find((x) => x.key === sg?.key), p = Store.prefs(), bp = Store.checkResults("blood_pressure")[0];
  return {
    ...lastNight(today), next: next ? { name: next.name, bonus: !!sg?.bonus } : null, nothing: sg && !sg.bonus && !next ? sg.reason : null, done: sessionsIn(today, today).map((w) => w.title), week: weekSoFar(today),
    row: runOf(today, (ws) => ws.length > 0), hard: runOf(today, (ws) => ws.some(wasHard)), sore: soreSince(addDays(today, -2), today),
    pressure: !!bp && daysBetween(bp.date, today) <= 2 && pressureLevel(bp.result.systolic, bp.result.diastolic) === "very_high",
    said: p.fineOn === today ? "fine" : p.restOn === today ? "rest" : null,
  };
}
/** Today's call, or null with nothing at all to go on: no plan, no watch and nothing logged. */
export function todaysCall(today = todayDate()): { call: Call; facts: CallFacts } | null {
  const facts = callFacts(today), plan = Store.planOn(today), inPlan = !!plan && today >= plan.startsOn && today <= plan.endsOn;
  if (!inPlan && facts.sleep == null && facts.hr == null && !facts.done.length && !facts.pressure && !facts.sore) return null;
  // With no plan nothing's ever "due", so it goes by how recovered you are.
  if (!inPlan) facts.next = { name: "Anything you fancy", bonus: false };
  return { call: callFor(facts), facts };
}

// ---------------- the tiles ----------------
/** good = going well, watch = worth a look, plain = just so you know, none = no figures. */
export type Tone = "good" | "watch" | "plain" | "none";
export interface Tile { value: string; text: string; tone: Tone }
/** How you've recovered, in words: each figure against your own usual. */
export function recoveryTile(today: string): Tile {
  const f = lastNight(today), s = signsOf(f), bits = [f.hr != null && "Heart rate " + Math.round(f.hr) + (f.hrUsual != null ? ", usual " + Math.round(f.hrUsual) : ""), f.hrv != null && "HRV " + Math.round(f.hrv) + (f.hrvUsual != null ? ", usual " + Math.round(f.hrvUsual) : "")].filter((x): x is string => !!x);
  if (!bits.length) return { value: "–", text: "No watch data today", tone: "none" };
  if (f.hrUsual == null && f.hrvUsual == null) return { value: f.hr != null ? Math.round(f.hr) + " bpm" : Math.round(f.hrv!) + " ms", text: "Still learning your usual", tone: "plain" };
  const off = s.over >= 5 || s.low;
  return { value: off ? "Below usual" : "Normal", text: bits.join(". "), tone: off ? "watch" : "good" };
}
/** Your 7-day average weight, and which way it's going. Going up is never marked as bad: it bounces. */
export function weightTile(today: string): Tile {
  const w = weightIn(addDays(today, -6), today, addDays(today, -7)), latest = Store.weighIns()[0], plan = Store.planOn(today), goal = plan && goalWeight(plan);
  if (!w) return latest ? { value: latest.kg.toFixed(1) + " kg", text: "Last weighed " + relativeDate(latest.date, today), tone: "plain" } : { value: "–", text: "Tap to weigh in", tone: "none" };
  const c = w.change, small = c == null || Math.abs(c) < 0.15, towards = goal != null && c != null && Math.abs(w.kg - goal) > 0.5 && (goal < w.kg ? c < 0 : c > 0);
  return { value: w.kg.toFixed(1) + " kg", text: c == null ? "This week's average" : small ? "Steady on last week" : (c < 0 ? "Down " : "Up ") + Math.abs(c).toFixed(1) + " on last week", tone: !small && towards ? "good" : "plain" };
}
