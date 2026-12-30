/* review.ts — the weekly check-in: what you did, what changed and one suggestion. This gathers
   the facts and carries out what you choose. The rules themselves are in lib/review.ts. */
import * as Garmin from "./garmin";
import * as Store from "./store";
import { aimIn, averageOf, bestsIn, foodIn, hoursAndMinutes, lastKcalMove, liftsIn, metric, METRICS, minutesIn, sessionsIn, sleepOn, stuckLifts, usual, weightIn } from "./figures";
import { purposeOf } from "../lib/calories";
import { figureText, hoursText, pressureAverage, pressureLevel } from "../lib/checkins";
import { addDays, daysBetween, longDate, mondayOf, relativeDate, todayDate } from "../lib/dates";
import { goalWeight, phaseOn, schemeText } from "../lib/plan";
import { advise, isMissed, roughNight, soundsSore, weekToReview, type Advice, type Do, type WeekFacts } from "../lib/review";
import { num, setsText, weekAverage } from "../lib/training";

const list = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0] || "");
const n0 = (x: number) => Math.round(x).toLocaleString("en-GB");
const plural = (n: number, one: string, many = one + "s") => (n === 1 ? "1 " + one : n + " " + many);
export const aimText = (n: number) => { const lo = Math.floor(n + 0.05), hi = Math.ceil(n - 0.05); return lo >= hi ? String(Math.round(n)) : lo + " or " + hi; };

export function factsFor(week: string): WeekFacts {
  const today = todayDate(), to = addDays(week, 6), upTo = to < today ? to : today, plan = Store.planOn(today), phase = plan && phaseOn(plan, today);
  const sessions = (w: string) => sessionsIn(w, addDays(w, 6)), kg = (day: string) => { const a = weekAverage(Store.weighIns(), day); return a && a.n >= 2 ? a.avg : null; };   // one weigh-in on its own is too jumpy to judge by
  let missed = 0, hard = 0;
  for (let w = week; missed < 6 && isMissed(sessions(w).length, aimIn(w, addDays(w, 6))); w = addDays(w, -7)) missed++;
  for (let w = week; hard < 12; w = addDays(w, -7)) { const s = sessions(w); if (s.length < Math.max(2, Math.floor(aimIn(w, addDays(w, 6), "floor"))) || s.some((x) => x.snapshot?.ease)) break; hard++; }
  const mine = sessions(week), rated = mine.flatMap((w) => Store.workoutSets(w.key)).filter((e) => e.done && e.effort), food = foodIn(week, upTo);
  const sleep = averageOf(metric("sleep"), week, upTo), of = (id: string) => { const a = averageOf(metric(id), week, upTo); return a && a.n >= 3 ? a.value : null; };
  const bp = pressureAverage(Store.checkResults(), upTo), latest = Store.checkResults("blood_pressure").find((c) => c.date <= upTo && c.date >= week), worst = latest && pressureLevel(latest.result.systolic, latest.result.diastolic) === "very_high" ? latest.result : bp;
  const level = worst && pressureLevel(worst.systolic, worst.diastolic), goalKg = plan ? goalWeight(plan) : null, moved = phase && lastKcalMove(today), next = phase && plan.phases.find((p) => p.from > today && p.kcal !== phase.kcal);
  return {
    week, today, plan: !!phase, endsOn: plan?.endsOn || null, started: !!plan && sessionsIn(plan.startsOn, today).length > 0, sessions: mine.length, aim: aimIn(week, to), floor: aimIn(week, to, "floor"), missed,
    kg: kg(upTo), kg2: kg(addDays(upTo, -14)), kg3: kg(addDays(upTo, -21)), goalKg, hold: !!phase && purposeOf(phase, kg(upTo), goalKg) === "hold", kcalMoved: moved ? { days: moved.days, by: moved.now - moved.was } : null, kcalNext: next && phase ? { days: daysBetween(today, next.from), by: next.kcal - phase.kcal } : null,
    food: food?.days ? { days: food.days, kcal: food.kcal, protein: food.protein } : null, targets: phase ? { kcal: phase.kcal, protein: phase.protein, steps: phase.steps } : null,
    usesFood: Store.rows("food").some((e) => e.date > addDays(upTo, -28)),
    sleep: sleep?.value ?? null, nights: sleep?.n || 0, hr: of("hr"), hrUsual: usual(metric("hr"), week), hrv: of("hrv"), hrvUsual: usual(metric("hrv"), week),
    hardWeeks: hard, grind: rated.length >= 5 ? rated.filter((e) => e.effort === "grind").length / rated.length : 0,
    stuck: stuckLifts(today).map((x) => ({ name: x.item.name, session: x.session, sessionName: x.sessionName, item: x.item.id, at: setsText([x.best], x.load), weeks: x.weeks, min: x.item.min || 0, max: x.item.max || 0 })),
    pressure: worst && (level === "high" || level === "very_high") ? { level, text: worst.systolic + "/" + worst.diastolic } : null,
  };
}

/** "Food": "2,026 kcal a day", and where to see more. */
export interface Line { name: string; text: string; href: string }
export interface Review { week: string; to: string; over: boolean; did: Line[]; changed: Line[]; sore: Line[]; advice: Advice; /** What you chose, once you have. */ chosen: string | null; seen: boolean }
export function reviewFor(week: string): Review {
  const today = todayDate(), to = addDays(week, 6), upTo = to < today ? to : today, before = addDays(week, -7), did: Line[] = [], changed: Line[] = [];
  const mine = sessionsIn(week, to), aim = aimIn(week, to), minutes = minutesIn(mine), lifts = liftsIn(week, upTo), records = bestsIn(week, upTo);
  did.push({ name: "Training", text: (aim ? mine.length + " of " + aimText(aim) + " sessions" : mine.length ? plural(mine.length, "session") : "no sessions") + (minutes ? ", " + hoursAndMinutes(minutes) + " in all" : ""), href: "#/history" });
  if (records.length) did.push({ name: records.length > 1 ? "Personal bests" : "Personal best", text: list(records.slice(0, 4).map((l) => l.name.toLowerCase() + " " + setsText([l.set], l.load))), href: "#/lifts" });
  const food = foodIn(week, upTo);
  if (food?.days) did.push({ name: "Food", text: n0(food.kcal) + " kcal and " + n0(food.protein) + " g of protein a day" + (food.target ? ", with targets of " + n0(food.target.kcal) + " and " + n0(food.target.protein) + " g" : "") + ". From " + plural(food.days, "full day"), href: "#/food" });
  const steps = averageOf(metric("steps"), week, upTo), phase = Store.planOn(upTo) && phaseOn(Store.planOn(upTo)!, upTo);
  if (steps) did.push({ name: "Steps", text: n0(steps.value) + " a day" + (phase?.steps ? ", with a target of " + n0(phase.steps) : ""), href: "#/progress/week@" + week });

  const kg = weightIn(week, upTo, addDays(upTo, -7));
  if (kg) changed.push({ name: "Weight", text: kg.kg.toFixed(1) + " kg on average" + (kg.change == null ? "" : Math.abs(kg.change) < 0.05 ? ", the same as the week before" : ", " + (kg.change < 0 ? "down " : "up ") + num(Math.round(Math.abs(kg.change) * 10) / 10) + " kg on the week before"), href: "#/body" });
  const up = lifts.filter((l) => l.main && !l.record && (l.change || 0) > 0.005), down = lifts.filter((l) => l.main && (l.change || 0) < -0.03);
  if (up.length) changed.push({ name: "Stronger", text: list(up.map((l) => l.name.toLowerCase())), href: "#/lifts" });
  if (down.length) changed.push({ name: "Down on last time", text: list(down.map((l) => l.name.toLowerCase())), href: "#/lifts" });
  for (const m of METRICS.filter((x) => ["sleep", "hr", "hrv"].includes(x.id))) {
    const now = averageOf(m, week, upTo), was = averageOf(m, before, addDays(week, -1));
    if (!now || now.n < 3) continue;
    const by = was && was.n >= 3 ? now.value - was.value : null, small = by == null || Math.abs(by) < (m.id === "sleep" ? 0.17 : 1);
    changed.push({ name: m.name, text: m.text(now.value) + (m.id === "sleep" ? " a night" : "") + (by == null ? "" : small ? ", about the same" : ", " + (by > 0 ? "up " : "down ") + (m.id === "sleep" ? hoursText(Math.abs(by)) : Math.round(Math.abs(by)))), href: "#/progress/week@" + week });
  }
  const scans = Store.checkResults("body_scan"), scan = scans.find((c) => c.date >= week && c.date <= upTo), last = scan && scans.find((c) => c.date < week);
  if (scan) changed.push({ name: "Body scan", text: (["muscle_kg", "fat_kg", "body_fat_pct"].flatMap((k) => { const v = scan.result[k], w = last?.result[k]; return v == null ? [] : [{ muscle_kg: "muscle ", fat_kg: "fat ", body_fat_pct: "body fat " }[k] + figureText(k, v) + (w == null || Math.abs(v - w) < 0.05 ? "" : " (" + (v > w ? "up " : "down ") + num(Math.round(Math.abs(v - w) * 10) / 10) + ")")]; }).join(", ") || "saved"), href: "#/body" });

  const sore = Store.workoutsNewestFirst().filter((w) => !w.legacy && w.date >= week && w.date <= upTo && w.sessionKey).flatMap((w) => [w.notes, ...Store.workoutSets(w.key).map((e) => e.note)].filter(soundsSore).slice(0, 1).map((note) => ({ name: w.title, text: "You wrote “" + (note.length > 90 ? note.slice(0, 88).trim() + "…" : note.trim()) + "” " + (w.date === today ? "today" : "on " + longDate(w.date).split(" ")[0]), href: "#/session/" + encodeURIComponent(w.sessionKey!) }))).slice(0, 2);
  const p = Store.prefs().review, mineNow = p?.week === week ? p : null;
  return { week, to, over: to < today, did, changed, sore, advice: advise(factsFor(week)), chosen: mineNow?.did || null, seen: !!mineNow };
}

/** The check-in to show on Insights, or null. */
export function dueReview(): string | null {
  const today = todayDate(), last = addDays(mondayOf(today), -7), week = weekToReview(today, isMissed(sessionsIn(last, addDays(last, 6)).length, aimIn(last, addDays(last, 6))));
  if (!week || Store.needsStage1() || Store.isPartial() || (Store.prefs().review?.week || "") >= week || addDays(week, 6) < Store.dayOne()) return null;
  return sessionsIn(week, addDays(week, 6)).length || aimIn(week, addDays(week, 6)) ? week : null;   // nothing to say before you've started
}
/** The latest one there is: this week's from Sunday, otherwise last week's. */
export const latestReview = () => weekToReview(todayDate(), true)!;

/** Put it away without choosing anything. */
export function putAway(week: string) { if (Store.prefs().review?.week !== week) Store.setPrefs({ review: { week, did: "" } }); }
/** Do one thing the app suggested. Gives back what happened, in words, and the plan changes it made. */
export function doIt(choice: Do): { said: string; ids: string[] } {
  const today = todayDate(), plan = Store.planOn(today);
  let said = "Left as it was", ids: string[] = [];
  if (choice.what === "push_back") { ids = [Store.pushBack(choice.days)]; said = "Plan moved back " + (choice.days === 7 ? "a week" : choice.days / 7 + " weeks"); }
  else if (choice.what === "lighter_week") { ids = Store.lighterWeek(); said = "The next 7 days are lighter"; }
  else if (choice.what === "targets") {
    const phase = plan && phaseOn(plan, today);
    if (!phase) throw new Error("You're not inside a plan today.");
    ids = [Store.changePlan({ kind: "set_phase", payload: { phase: phase.id, fields: choice.fields } }, today, null)];
    said = choice.fields.kcal ? "Your target is now " + n0(choice.fields.kcal) + " kcal" : "Your target is now " + n0(choice.fields.steps!) + " steps";
  } else if (choice.what === "reps") {
    const item = plan?.sessions.find((s) => s.key === choice.session)?.items.find((i) => i.id === choice.item);
    if (!item) throw new Error("That exercise isn't in your plan any more.");
    const { id: _id, alts: _alts, scheme: _scheme, ...rest } = item, exercise = { ...rest, min: choice.min, max: choice.max };
    ids = [Store.changePlan({ kind: "set_exercise", payload: { session: choice.session, item: choice.item, exercise } }, today, null)];
    said = item.name + " is now " + schemeText(exercise);
  }
  return { said, ids };
}
/** Do what you chose at the check-in. Gives back what happened, and how to undo it. */
export function carryOut(week: string, choice: Do): { said: string; undo: (() => void) | null } {
  const was = Store.prefs().review, { said, ids } = doIt(choice);
  Store.setPrefs({ review: { week, did: said } });
  return { said, undo: ids.length ? () => { ids.forEach(Store.undoChange); Store.setPrefs({ review: was }); } : null };
}

// ---------------- today ----------------
/** After a poor night: why today might be better lighter. Null if you've said you're fine. */
export function poorNight(): { why: string; ill: boolean } | null {
  const today = todayDate(), g = Garmin.dayOn(today);
  if (Store.prefs().fineOn === today) return null;
  return roughNight({ sleep: sleepOn(today), hr: g?.hr_rest ?? null, hrUsual: usual(metric("hr"), today), hrv: g?.hrv ?? null, hrvUsual: usual(metric("hrv"), today), hrvStatus: g?.hrv_status });
}
export const whenSynced = (today: string) => { const l = Garmin.lastSync(); return l ? (daysBetween(l.day, today) < 1 ? "at " + new Date(l.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : relativeDate(l.day, today)) : ""; };
