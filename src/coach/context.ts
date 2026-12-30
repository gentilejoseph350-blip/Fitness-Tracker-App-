/* context.ts — what the coach is told with each message, and the same facts for "Copy progress
   for Claude". Plain text, newest first. It's sent (and paid for) every time, so recent things
   are in full and older ones in brief. But nothing is left out altogether: every exercise you've
   ever logged has a line, so does every session, and the detail behind them can be looked up
   (see lookup.ts). */
import * as Garmin from "../data/garmin";
import * as Review from "../data/review";
import * as Store from "../data/store";
import { todaysCall } from "../data/call";
import { lookAt, SPAN, targetNow } from "../data/eating";
import { suggestedNow } from "../data/suggest";
import { aimIn, averageOf, daysIn, firstDay, foodIn, liftedIn, metric, METRICS, minutesIn, musclesIn, periodOf, sessionsIn, startDay, stuckLifts, trendFor, usual } from "../data/figures";
import { foodOn, targetsOn } from "../data/foodList";
import { homeParts } from "../data/home";
import { mealName, type FoodEntry } from "../data/tables";
import { CHECKS, KINDS, pressureAverage, pressureNote, resultText } from "../lib/checkins";
import { addDays, dayDate, longDate, mondayOf, todayDate, localDay } from "../lib/dates";
import { MUSCLES, MUSCLE_IDS, setsWord } from "../lib/exercises";
import { amountText, foodKey, nice, pickOf, totals, WATER } from "../lib/food";
import { aWeek, daysText, oftenText, phaseOn, programme, schemeText, snapshotOf, stageIndex, weekOf, type Load } from "../lib/plan";
import { bestBy, num, setsText, weekAverage, type LoggedSet } from "../lib/training";
import { activityText, typeName, type DayFigures } from "../lib/watch";
import { describeAction, type ChatAction } from "./actions";

/** The exact ids the coach may point at, so it can't make up a session. */
export interface Catalogue { sessions: string[]; targets: string[]; phases: string[]; home: string[] }
export function buildCatalogue(): Catalogue {
  const today = todayDate(), plan = Store.planOn(today), home = homeParts().map((p) => p.id);
  if (!plan) return { sessions: [], targets: [], phases: [], home };
  return {
    sessions: plan.sessions.map((s) => s.key),
    targets: plan.sessions.flatMap((s) => (snapshotOf(plan, s.key, today)?.items || []).map((i) => s.key + "/" + i.id)),
    phases: plan.phases.map((f) => f.id), home,
  };
}

/** Ids go in [square brackets], and only when the coach needs them. */
type Tag = (id: string) => string;
/** As many lines as there's room for, then how many didn't fit. */
export function fit(lines: string[], room: number, left: (n: number) => string): string[] {
  let size = 0, i = 0;
  while (i < lines.length && size + lines[i].length < room) size += lines[i++].length + 1;
  return i < lines.length ? [...lines.slice(0, i), left(lines.length - i)] : lines;
}

function thePlan(L: string[], today: string, tag: Tag) {
  const plan = Store.planOn(today);
  if (!plan) { L.push("", "No training plan is loaded."); return; }
  const f = phaseOn(plan, today), b = weekOf(plan, today), done = Store.finished(), at = programme(plan, today);
  L.push("", "## Plan: " + plan.name + " (" + plan.startsOn + " to " + plan.endsOn + ")", "Goal: " + plan.goal + (plan.goalKg ? " (goal weight " + plan.goalKg + " kg)" : ""));
  if (at.state === "before") L.push("It hasn't started yet. Week 1 of " + at.weeks + " begins on " + plan.startsOn + ".");
  if (today > plan.endsOn) L.push("It has finished.");
  if (f && b) {
    L.push("Now: week " + at.week + " of " + at.weeks + ", phase " + f.name + ". Aim: " + f.aim + ".",
      "This week (Monday " + b.from + " to Sunday " + b.to + "): " + done.filter((d) => d.date >= b.first && d.date <= b.to).length + " sessions done, target " + b.target + ", minimum " + b.floor + ".");
    const sg = Store.suggestion(today);
    if (sg) L.push("App's suggestion today: " + (plan.sessions.find((s) => s.key === sg.key)?.name || "nothing required") + ". " + sg.reason);
  }
  L.push("Phases:", ...plan.phases.map((x) => "- " + x.name + tag(x.id) + " " + x.from + " to " + x.to + ": " + x.kcal + " kcal, " + x.protein + " g protein" + (x.fat ? ", " + x.fat + " g fat" : "") + ", " + x.steps + " steps, " + aWeek(x.target) + " sessions a week (minimum " + aWeek(x.floor) + "). " + x.aim));
  const soon = plan.checkins.filter((c) => c.date >= addDays(today, -3)).slice(0, 5);
  if (soon.length) L.push("Check-ins: " + soon.map((c) => c.date + tag(c.id || "") + " " + c.items.join(", ")).join("; "));
  if (plan.rules.length) L.push("Rules: " + plan.rules.join(" "));

  L.push("", "## Sessions as planned today");
  for (const s of plan.sessions) {
    const snap = snapshotOf(plan, s.key, today)!, at = stageIndex(plan, s, today);
    L.push("### " + s.name + tag(s.key) + ", " + s.minutes + " min, " + oftenText(s.perBlock) + ", " + daysText(s.days) + (s.cut ? " (cut down, just for today)" : ""));
    if (s.stages?.length) L.push("Stages: " + s.stages.map((x, i) => i + 1 + " " + x.name + (i === at ? " (now)" : "")).join(", "));
    for (const i of snap.items) {
      const last = Store.lastTime(i.name, null, today);
      L.push("- " + i.name + tag(s.key + "/" + i.id) + " " + schemeText(i) + (last ? "; last " + last.date + ": " + setsText(last.sets, i.load) + (last.notes.length ? " (noted: " + last.notes.join("; ").slice(0, 200) + ")" : "") : ""));
    }
  }
  const live = Store.planChanges().filter((c) => !c.undoneAt && !(c.to && c.to < today)).slice(0, 15);
  if (live.length) L.push("", "## Changes made to the plan", ...live.map((c) => "- from " + c.from + (c.to ? " (until " + c.to + ")" : "") + ": " + c.summary));
  const moved = Store.moves(today);
  if (moved.length) L.push("Moved: " + moved.map((m) => (plan.sessions.find((x) => x.key === m.key)?.name || m.key) + " to " + m.day).join(", "));
}

export const foodLine = (e: FoodEntry) => e.name + (e.amount ? ", " + amountText(e.amount, e.unit) : "") + " (" + e.kcal + " kcal, " + (e.protein == null ? "?" : Math.round(e.protein)) + " g protein" + (e.estimated ? ", estimate" : "") + ")";
function theFood(L: string[], today: string, tag: Tag) {
  if (Store.needsStage2()) return;
  const t = targetsOn(today), eaten = foodOn(today), sum = totals(eaten);
  L.push("", "## Food");
  if (t) L.push("Today's targets: " + t.kcal + " kcal, " + t.protein + " g protein, " + t.carbs + " g carbs, " + t.fat + " g fat. Left: " + (t.kcal - sum.kcal) + " kcal, " + Math.max(0, Math.round(t.protein - sum.protein)) + " g protein.");
  for (const d of [today, addDays(today, -1)]) {
    const day = foodOn(d);
    L.push((d === today ? "Today so far" : "Yesterday") + ": " + (day.length ? "" : "nothing logged"));
    for (const m of new Set(day.map((e) => e.meal))) L.push("- " + mealName(m) + ": " + day.filter((e) => e.meal === m).map(foodLine).join("; "));
  }
  const days = Array.from({ length: 13 }, (_, i) => addDays(today, -2 - i)).map((d) => ({ d, x: foodOn(d) })).filter((y) => y.x.length);
  if (days.length) L.push("Earlier days: " + days.map((y) => { const s = totals(y.x); return y.d + " " + s.kcal + " kcal, " + Math.round(s.protein) + " g protein"; }).join("; "));
  const l = lookAt(today), why = targetNow(today);
  if (l.enough) L.push("What the app says about the last " + SPAN + " days, from " + l.days + " full days: " + Math.round(l.kcal) + " kcal and " + Math.round(l.protein) + " g protein a day. " + [...l.good, ...l.missing].map((p) => p.title + ": " + p.text).join(" ") + (l.goal ? " " + l.goal.title + ". " + l.goal.text : ""));
  if (why) L.push("Why the app says the target is " + why.title + ": " + why.lines.join(" ") + (why.advice ? " It's suggesting: " + why.advice.title + "." : ""));
  const uses = new Map<string, number>();
  for (const e of Store.rows("food")) if (e.date >= addDays(today, -60)) uses.set(foodKey(e), (uses.get(foodKey(e)) || 0) + 1);
  const saved = Store.rows("foods").sort((a, b) => (uses.get("mine:" + b.id) || 0) - (uses.get("mine:" + a.id) || 0)).slice(0, 25);
  if (saved.length) L.push("Saved foods:", ...saved.map((f) => { const p = pickOf(f); return "- " + f.name + (f.brand ? " (" + f.brand + ")" : "") + tag("f:" + f.id.slice(0, 6)) + " per " + nice(f.per) + " " + f.unit + ": " + f.kcal + " kcal, " + (f.protein ?? "?") + " g protein" + (p.serving ? "; 1 " + p.serving.name + " = " + nice(p.serving.amount) + " " + f.unit : ""); }));
  const meals = Store.rows("meals").slice(0, 15);
  if (meals.length) L.push("Saved meals:", ...meals.map((m) => "- " + m.name + tag("m:" + m.id.slice(0, 6)) + " " + totals(m.items).kcal + " kcal: " + m.items.map((i) => i.name).join(", ").slice(0, 160)));
  const often = new Map<string, FoodEntry>();   // the last time they had each one
  for (const e of Store.rows("food")) { const k = foodKey(e), was = often.get(k); if ((uses.get(k) || 0) > 1 && e.name !== WATER && (!was || e.date > was.date)) often.set(k, e); }
  const most = Array.from(often).sort((a, b) => uses.get(b[0])! - uses.get(a[0])!).slice(0, 20);
  if (most.length) L.push("Eaten most in the last 60 days, with the last amount: " + most.map(([k, e]) => foodLine(e) + " " + uses.get(k) + " times").join("; "));
  const drunk = eaten.filter((e) => e.name === WATER).reduce((n, e) => n + (e.amount || 0), 0);
  if (drunk) L.push("Water today: " + drunk + " ml");
}

function theBody(L: string[], today: string) {
  const w = Store.weighIns();
  if (w.length) {
    const avg = [0, 7, 14, 28].map((n) => weekAverage(w, addDays(today, -n)));
    L.push("", "## Weight", "Last weigh-ins: " + w.slice(0, 10).map((x) => x.date + " " + num(x.kg)).join(", ") + (w.length > 10 ? ". There are " + w.length + " in all, and the first was " + w[w.length - 1].date + " " + num(w[w.length - 1].kg) + " kg" : ""),
      "7-day average now, 1, 2 and 4 weeks ago: " + avg.map((x) => (x ? x.avg.toFixed(1) : "none")).join(", ") + " kg");
  }
  const all = Store.checkResults(), bp = pressureAverage(Store.checkResults("blood_pressure", true), today);
  if (all.length) L.push("", "## Results (newest first)", ...KINDS.flatMap((k) => { const mine = all.filter((c) => c.kind === k), few = mine.slice(0, k === "sleep" ? 7 : 4), first = mine[mine.length - 1]; return few.length ? ["- " + CHECKS[k].name + ": " + few.map((c, i) => c.date + " " + resultText(c, i === 0) + pressureNote(c) + (c.note ? " (" + c.note + ")" : "")).join("; ") + (mine.length > few.length ? ". There are " + mine.length + " in all, and the first was " + first.date + " " + resultText(first) : "")] : []; }));
  if (bp) L.push("Blood pressure average this week: " + bp.systolic + "/" + bp.diastolic + " over " + bp.n + " readings");
  const photos = Array.from(new Set(Store.rows("photos").map((p) => p.date))).sort();
  if (photos.length) L.push("Progress photos: taken on " + photos.length + (photos.length === 1 ? " day" : " days") + ", last on " + photos[photos.length - 1] + ". You can't see them. The Photos screen has a button that asks for a comment on two of them.");
  const best = Store.bestLifts(), lifts = Store.LIFTS.filter((l) => best[l.key]).map((l) => l.name + " " + num(best[l.key]!.kg) + " kg (" + localDay(best[l.key]!.recordedAt) + ")");
  if (lifts.length) L.push("Tested one-rep maxes: " + lifts.join(", "));
}

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
export const watchText = (g: DayFigures) => [g.sleep_s && "slept " + metric("sleep").text(g.sleep_s / 3600) + (g.sleep_score ? " (score " + g.sleep_score + ")" : ""), g.hr_rest && "resting heart rate " + g.hr_rest, g.hrv && "HRV " + g.hrv + (g.hrv_status ? " (" + g.hrv_status + ")" : ""), g.stress && "stress " + g.stress, g.steps != null && n0(g.steps) + " steps", g.kcal_total && n0(g.kcal_total) + " kcal burned"].filter(Boolean).join(", ");
/** The last week from the watch, and what's normal for them. Activities are named by their
    kind: Garmin's own names can say where they were. */
function theWatch(L: string[], today: string) {
  if (Store.needsStage2()) return;
  if (!Garmin.isOn()) { L.push("", "No watch is connected, so any sleep figures above were typed in, and there are no steps or calories burned."); return; }
  const days = daysIn(addDays(today, -6), today).reverse().flatMap((d) => { const g = Garmin.dayOn(d); return g ? [{ d, g }] : []; });
  L.push("", "## From their Garmin watch");
  if (!days.length) L.push("Nothing in the last 7 days.");
  for (const { d, g } of days) L.push("- " + d + (d === today ? " (last night, and today so far)" : "") + ": " + watchText(g));
  const normal = METRICS.filter((m) => m.id !== "battery").flatMap((m) => { const v = usual(m, today); return v == null ? [] : [m.name + " " + m.text(v)]; });
  if (normal.length) L.push("Their usual, from the 4 weeks before today: " + normal.join(", ") + ".");
  const since = METRICS.flatMap((m) => { const t = trendFor(m, today); return !t ? [] : m.rare ? [m.name + " " + m.text(t.now) + " on " + t.on + (t.was == null ? "" : " and " + m.text(t.was) + " on " + t.from)] : t.was == null ? [] : [m.name + " " + m.text(t.now) + " now and " + m.text(t.was) + " in their first week"]; });
  if (since.length) L.push("Since they started, on " + startDay(today) + ": " + since.join("; ") + ".");
  const loose = Garmin.activities().filter((a) => a.date > addDays(today, -7) && !Garmin.workoutFor(a)).slice(0, 8).map((a) => a.date + " " + typeName(Garmin.figures(a).type) + ", " + activityText(Garmin.figures(a)));
  if (loose.length) L.push("Recorded by the watch but not in their history: " + loose.join("; "));
}
function theCheckIn(L: string[]) {
  if (Store.needsStage1() || Store.isPartial()) return;
  const r = Review.reviewFor(Review.latestReview());
  if (!Store.workoutsNewestFirst().some((w) => !w.legacy && w.completed)) return;
  L.push("", "## Weekly check-in, " + r.week + " to " + r.to, "The app suggested: " + r.advice.title + ". " + r.advice.why, r.chosen ? "They chose: " + r.chosen + "." : "They haven't chosen anything.");
}

/** What the app itself is saying today, so the two of you agree. */
function theCall(L: string[], today: string) {
  const t = todaysCall(today);
  if (t) L.push("", "## The app's call for today, as it says on their Insights screen", { train: "Train", easy: "Go easy", rest: "Rest", done: "Done for today" }[t.call.word] + ". " + t.call.why);
  const also = suggestedNow(today);
  if (also.length) L.push("", "## What the app is also suggesting", ...also.map((s) => "- " + s.title + ". " + s.why));
}

/** Sets in words, saying what they count when it isn't reps. */
export const setsIn = (sets: LoggedSet[], load: Load, unit: string) => setsText(sets, load) + (load === "per_hand" ? " (each hand)" : "") + (unit !== "reps" && sets.some((x) => x.amount) ? " " + unit : "");
const unitOf = (x: Store.Workout, name: string) => Store.setsOf(x.key, name)[0]?.unit || "reps";
/** One session in full: how it went, then each exercise. */
export function sessionLines(x: Store.Workout): string[] {
  const watch = Garmin.activitiesFor(x).map((a) => activityText(Garmin.figures(a))).filter(Boolean).join("; ");
  return [
    "- " + dayDate(x.date) + " (" + x.date + ") " + x.title + (x.legacy ? " (old programme)" : Store.isExtra(x) ? " (not in the plan)" : "") + (x.snapshot?.ease ? " (lighter day)" : "") + (x.completed ? "" : " (not finished)") + (x.minutes ? ", " + x.minutes + " min" : "") + (x.effort ? ", felt " + x.effort : "") + (watch ? ", watch: " + watch : "") + (x.notes ? ", note: " + JSON.stringify(x.notes.slice(0, 400)) : ""),
    ...Store.exercisesIn(x).map((n) => {
      const notes = Store.setsOf(x.key, n).filter((e) => e.note.trim()).map((e) => "set " + (e.index + 1) + ": " + e.note.trim());
      return "  - " + n + ": " + setsIn(Store.loggedSets(x, n), Store.loadOf(x, n), unitOf(x, n)) + (notes.length ? " (noted: " + notes.join("; ").slice(0, 200) + ")" : "");
    }),
  ];
}
/** Anything that was really done: the old programme's sessions only count if they were finished. */
export const didIt = (x: Store.Workout) => (x.legacy ? x.completed : Store.hasContent(x));

/** Every exercise there's ever been a set of, the most recent first: how often, the first time,
    the best and the latest. Nothing logged is ever missing from here. */
export function everyExercise(): { name: string; load: Load; unit: string; days: { date: string; sets: LoggedSet[]; session: string }[]; line: string }[] {
  const by = new Map<string, { name: string; load: Load; unit: string; old: boolean; days: { date: string; sets: LoggedSet[]; session: string }[] }>();
  for (const x of Store.workoutsNewestFirst()) if (didIt(x)) for (const name of Store.exercisesIn(x)) {
    const e = by.get(name.toLowerCase()) || { name, load: Store.loadOf(x, name), unit: unitOf(x, name), old: true, days: [] };
    e.days.push({ date: x.date, sets: Store.loggedSets(x, name), session: x.title }); e.old &&= x.legacy;
    by.set(name.toLowerCase(), e);
  }
  return Array.from(by.values(), (e) => {
    const top = (sets: LoggedSet[]) => (e.load === "none" ? null : bestBy("weight", sets)) || bestBy("amount", sets), said = (sets: LoggedSet[]) => setsIn(sets, e.load, e.unit);
    const tops = e.days.flatMap((d) => { const b = top(d.sets); return b ? [{ date: d.date, ...b }] : []; }), n = new Set(e.days.map((d) => d.date)).size, all = e.days.reduce((k, d) => k + d.sets.length, 0);
    const better = (a: (typeof tops)[number], b: (typeof tops)[number]) => (b.value > a.value || (b.value === a.value && (b.set.amount || 0) > (a.set.amount || 0)) ? b : a);
    const best = tops.length ? tops.reduce(better) : null, first = tops[tops.length - 1], last = e.days[0];
    const line = "- " + e.name + (e.old ? " (old programme)" : "") + ": " + (n === 1 ? last.date + ", " : n + " days, " + all + " sets, " + (first && n > 1 ? "first " + said([first.set]) + " on " + first.date + ", best " + said([best!.set]) + " on " + best!.date + ", " : "") + "latest on " + last.date + " ") + (best ? said(last.sets) : "ticked off with no numbers");
    return { name: e.name, load: e.load, unit: e.unit, days: e.days, line };
  });
}

const FULL = 14;
function theTraining(L: string[], today: string): Store.Workout[] {
  const mine = Store.workoutsNewestFirst().filter(didIt), open = mine.find((x) => x.date === today && !x.completed);
  if (open) L.push("", "In the gym now, not finished: " + open.title + ".");
  L.push("", "## Recent sessions in full (newest first)");
  if (!mine.length) L.push("None logged yet.");
  let room = 16000, shown = 0;
  for (const x of mine) {
    const lines = sessionLines(x), size = lines.join("\n").length;
    if (shown >= FULL || size > room) break;
    L.push(...lines); room -= size; shown++;
  }
  const stuck = stuckLifts(today), all = everyExercise();
  if (stuck.length) L.push("Main lifts that have stopped going up: " + stuck.map((x) => x.item.name + " (best " + setsText([x.best], x.load) + ", not beaten in " + x.sessions + " sessions since " + x.since + ")").join(", "));
  if (all.length) L.push("", "## Every exercise they've ever logged (" + all.length + ", most recent first)", ...fit(all.map((e) => e.line), 14000, (n) => "And " + n + " more, not done for longer: " + all.slice(-n).map((e) => e.name).join(", ").slice(0, 10000)));
  return mine.slice(shown);
}
function theMuscles(L: string[], today: string) {
  const week = musclesIn(mondayOf(today), today), month = musclesIn(addDays(today, -27), today);
  if (!month.total) return;
  L.push("", "## Sets for each muscle: this week, then the last 4 weeks (an estimate, from the exercises' names)", MUSCLE_IDS.map((m) => MUSCLES[m].name + " " + setsWord(week.sets[m]).replace(/ sets?$/, "") + " / " + setsWord(month.sets[m])).join(", "));
  if (month.blank.length) L.push("No sets to go by, so not counted: " + Array.from(new Set(month.blank)).join(", "));
}

/** What some days add up to, in a line. Anything there's nothing for is left out. */
export function spanLine(from: string, to: string, today: string): string | null {
  const ws = sessionsIn(from, to), aim = aimIn(from, to), min = minutesIn(ws), kg = liftedIn(ws), w = weekAverage(Store.weighIns(), to < today ? to : today), food = foodIn(from, to);
  const avg = (id: string, words: (v: string) => string) => { const m = metric(id), a = averageOf(m, from, to); return a && words(m.text(a.value)) + " (" + a.n + (a.n === 1 ? " day)" : " days)"); };
  const bits = [
    (ws.length > 0 || aim > 0) && ws.length + (aim ? " of " + nice(aim) : "") + " sessions" + (min ? ", " + min + " min" : "") + (kg ? ", " + n0(kg) + " kg lifted" : ""),
    w && "weight " + w.avg.toFixed(1) + " kg", food && food.days > 0 && "ate " + n0(food.kcal) + " kcal and " + n0(food.protein) + " g protein a day (" + food.days + (food.days === 1 ? " full day" : " full days") + " logged)",
    avg("sleep", (v) => "slept " + v), avg("steps", (v) => v + " steps a day"), avg("hr", (v) => "resting heart rate " + v),
  ].filter(Boolean);
  return bits.length ? "- " + from + " to " + to + ": " + bits.join("; ") : null;
}
const WEEKS = 16;
/** Every week, then every month before that, right back to the first day there's anything for. */
function theTotals(L: string[], today: string) {
  const first = firstDay(), out: (string | null)[] = [];
  if (!first) return;
  let monday = mondayOf(today);
  for (let i = 0; i < WEEKS && addDays(monday, 6) >= first; i++, monday = addDays(monday, -7)) out.push(spanLine(monday, addDays(monday, 6), today));
  for (let to = addDays(monday, 6); to >= first; to = addDays(periodOf("month", to).from, -1)) out.push(spanLine(periodOf("month", to).from, to, today));
  const lines = out.filter((x): x is string => !!x);
  if (lines.length) L.push("", "## Week by week, newest first (by the month before that)", ...fit(lines, 9000, (n) => "And " + n + " more months before that."));
}
function theRest(L: string[], older: Store.Workout[]) {
  if (!older.length) return;
  L.push("", "## Every session before those", ...fit(older.map((x) => {
    const n = Store.exercisesIn(x), sets = n.reduce((k, e) => k + Store.loggedSets(x, e).length, 0);
    const bits = [n.length && n.length + (n.length === 1 ? " exercise" : " exercises") + ", " + sets + (sets === 1 ? " set" : " sets"), x.minutes && x.minutes + " min", x.effort && "felt " + x.effort, !x.completed && "not finished"].filter(Boolean);
    return "- " + x.date + " " + x.title + (x.legacy ? " (old programme)" : "") + (bits.length ? ": " + bits.join(", ") : "");
  }), 10000, (n) => "And " + n + " more before that."));
}

export function buildContext(withIds = true): string {
  const today = todayDate(), L: string[] = [], tag: Tag = (id) => (withIds && id ? " [" + id + "]" : ""), now = new Date();
  L.push("Today is " + longDate(today) + " (" + today + "), " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0") + ".");
  // The oldest sessions go last: if this ever gets too long, that's what is cut off.
  if (Store.isPartial()) L.push("Only the last 90 days have loaded so far.");
  const began = Store.prefs().startedOn;
  if (began) L.push(began > today ? "They're starting fresh on " + began + ", and everything before that is practice." : "They started fresh on " + began + ". Anything dated before it is old practice, so don't count it as progress on this programme.");
  if (Store.coachNotes().trim()) L.push("", "## About the person (their own notes)", Store.coachNotes().trim().slice(0, 4000));
  theCall(L, today);
  thePlan(L, today, tag);
  theFood(L, today, tag);
  theBody(L, today);
  theWatch(L, today);
  theCheckIn(L);
  if (withIds) L.push("", "## Their Insights screen", homeParts().map((p) => p.name + tag(p.id) + (p.shown ? "" : " (hidden)")).join(", "));
  theMuscles(L, today);
  const older = theTraining(L, today);
  theTotals(L, today);
  theRest(L, older);
  return L.join("\n");
}

/** What happened to the last few cards, so the coach knows what you accepted. A plan you
    haven't answered yet goes back in full, so it can be changed rather than started again. */
export function recentDecisions(messages: Store.ChatMessage[]): string {
  const acts = messages.slice(-12).flatMap((m) => m.actions).filter((a) => a.status !== "replaced").slice(-8);
  if (!acts.length) return "";
  const lastPlan = acts.filter((a) => a.type === "build_plan" && a.status === "proposed").pop();
  const full = (a: ChatAction) => { const { id: _i, status: _s, type: _t, said: _d, undo: _u, replaces: _r, ...rest } = a; return JSON.stringify(rest); };
  return "\n\n## Cards you proposed recently\n" + acts.map((a) => {
    const d = describeAction(a);
    return "- [" + a.id.slice(0, 6) + "] " + d.title + ": " + (a === lastPlan ? full(a) : d.lines.join("; ").slice(0, 500)) + " → " + (a.status === "proposed" ? "not answered yet" : a.status === "undone" ? "confirmed, then undone" : a.status);
  }).join("\n");
}
