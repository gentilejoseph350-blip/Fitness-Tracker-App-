/* wins.ts — what went well in a week. Only ever good news: there are no streaks to keep up, and
   nothing here mentions what you didn't do. Every line is counted from what's logged. */
import * as Store from "./store";
import { aimIn, bestsIn, daysIn, eatenOn, FULL_DAY_KCAL, hoursAndMinutes, liftsIn, metric, minutesIn, musclesIn, sessionsIn, sleepOn, targetsFor, weightIn } from "./figures";
import { addDays, todayDate } from "../lib/dates";
import type { Muscle } from "../lib/exercises";
import { goalWeight } from "../lib/plan";
import { setsText } from "../lib/training";

export interface Win { id: string; text: string; href: string }
/** As many as fit on a card. The rest are quieter versions of the same news. */
const MOST = 5;
/** The muscles a balanced week gets round to. */
const BIG: Muscle[] = ["quads", "hamstrings", "glutes", "chest", "lats", "shoulders"];
const and = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0] || "");
const days = (n: number) => n + (n === 1 ? " day" : " days");
const small = (x: string) => x.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

export function winsOf(monday: string): Win[] {
  const today = todayDate(), to = addDays(monday, 6), upTo = to < today ? to : today, over = to < today, out: Win[] = [], win = (id: string, text: string, href: string) => out.push({ id, text, href });
  if (upTo < monday) return [];
  const plan = Store.planOn(upTo), goal = plan && goalWeight(plan), kg = weightIn(monday, upTo, addDays(upTo, -7)), all = daysIn(monday, upTo), count = (on: (d: string) => boolean) => all.filter(on).length;
  const ws = sessionsIn(monday, upTo), aim = Math.round(aimIn(monday, to)), floor = Math.round(aimIn(monday, to, "floor")), n = ws.length, minutes = minutesIn(ws), long = minutes ? ", " + hoursAndMinutes(minutes) + " in all" : "";

  if (kg && goal != null && Math.abs(kg.kg - goal) <= 0.5) win("goal", "You're at your goal weight, " + goal + " kg", "#/body");
  const bests = bestsIn(monday, upTo);
  if (bests.length) win("best", (bests.length > 1 ? "Personal bests: " : "Personal best: ") + and([...bests.slice(0, 2).map((b) => small(b.name) + " " + setsText([b.set], b.load)), ...(bests.length > 2 ? [bests.length - 2 + " more"] : [])]), "#/lifts");
  if (n) win("sessions", (aim && n >= aim ? (n > aim ? "Past your target: " + n + " sessions" : "Target hit: all " + n + " sessions") : floor && n >= floor ? "Past your minimum: " + n + " sessions" : minutes ? hoursAndMinutes(minutes) + " of training" : n + (n === 1 ? " session" : " sessions") + " done") + (aim && n >= aim || floor && n >= floor ? long : ""), "#/history");
  // Too fast isn't something to cheer, so that's left to the coach's suggestions.
  if (kg?.change != null && goal != null && Math.abs(kg.kg - goal) > 0.5) {
    const by = Math.abs(kg.change);
    if (by >= 0.15 && by <= kg.kg * 0.012 && (goal < kg.kg ? kg.change < 0 : kg.change > 0)) win("weight", "Weight heading towards your goal", "#/body");
  }
  const up = liftsIn(monday, upTo).filter((l) => l.main && !l.record && (l.change || 0) > 0.005);
  if (up.length) win("stronger", "Stronger than last time on " + and(up.slice(0, 3).map((l) => small(l.name))), "#/lifts");
  const was = sessionsIn(addDays(monday, -7), addDays(upTo, -7)).length;
  if (was && n > was) win("more", n - was + " more " + (n - was === 1 ? "session" : "sessions") + (over ? " than the week before" : " than this time last week"), "#/history");
  const protein = count((d) => { const e = eatenOn(d), t = targetsFor(d); return !!e && !!t?.protein && e.protein >= t.protein * 0.95; });
  if (protein) win("protein", "Protein target met on " + days(protein), "#/food");
  const steps = count((d) => { const s = metric("steps").on(d), t = targetsFor(d); return s != null && !!t?.steps && s >= t.steps; });
  if (steps) win("steps", "Step target met on " + days(steps), "#/progress/week@" + monday);
  const nights = count((d) => (sleepOn(d) || 0) >= 7);
  if (nights) win("sleep", "7 hours of sleep or more on " + (nights === 1 ? "1 night" : nights + " nights"), "#/progress/week@" + monday);
  // Today's isn't over, so it isn't counted yet.
  const kcal = count((d) => { const e = eatenOn(d), t = targetsFor(d); return d < today && !!e && !!t && e.kcal >= FULL_DAY_KCAL && Math.abs(e.kcal - t.kcal) <= t.kcal * 0.1; });
  if (kcal) win("kcal", "Close to your calorie target on " + days(kcal), "#/food");
  const m = musclesIn(monday, upTo).sets;
  if (BIG.every((x) => m[x] >= 2)) win("muscles", "Every big muscle group trained", "#/muscles/" + monday);
  const first = Store.exerciseSeries().filter((x) => { const d = x.days[0]?.date; return !!d && d >= monday && d <= upTo; });
  if (first.length && sessionsIn("2000-01-01", addDays(monday, -1)).length) win("new", "Tried something new: " + and(first.slice(0, 2).map((x) => small(x.name))), "#/history");
  const logged = count((d) => { const e = eatenOn(d); return d < today && !!e && e.kcal >= FULL_DAY_KCAL; });
  if (logged >= 3 && !protein && !kcal) win("logged", "Food written down on " + days(logged), "#/food");
  return out.slice(0, MOST);
}
