/* context.ts — what the coach is told with each message, and the same facts for "Copy progress
   for Claude". Plain text, newest first, kept short: it's sent (and paid for) every time. */
import * as Garmin from "../data/garmin";
import * as Review from "../data/review";
import * as Store from "../data/store";
import { daysIn, metric, METRICS, stuckLifts, usual } from "../data/figures";
import { foodOn, targetsOn } from "../data/foodList";
import { homeParts } from "../data/home";
import { mealName, type FoodEntry } from "../data/tables";
import { CHECKS, KINDS, pressureAverage, pressureNote, resultText } from "../lib/checkins";
import { addDays, dayDate, daysBetween, longDate, todayDate, localDay } from "../lib/dates";
import { amountText, foodKey, nice, pickOf, totals, WATER } from "../lib/food";
import { aWeek, daysText, oftenText, phaseOn, schemeText, snapshotOf, stageIndex, weekOf, weekOn } from "../lib/plan";
import { bestBy, num, setsText, weekAverage } from "../lib/training";
import { activityText, typeName } from "../lib/watch";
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

function thePlan(L: string[], today: string, tag: Tag) {
  const plan = Store.planOn(today);
  if (!plan) { L.push("", "No training plan is loaded."); return; }
  const f = phaseOn(plan, today), b = weekOf(plan, today), done = Store.finished();
  L.push("", "## Plan: " + plan.name + " (" + plan.startsOn + " to " + plan.endsOn + ")", "Goal: " + plan.goal + (plan.goalKg ? " (goal weight " + plan.goalKg + " kg)" : ""));
  if (today < plan.startsOn) L.push("It hasn't started yet.");
  if (today > plan.endsOn) L.push("It has finished.");
  if (f && b) {
    L.push("Now: week " + weekOn(plan, today) + ", phase " + f.name + ". Aim: " + f.aim + ".",
      "This week (Monday " + b.from + " to Sunday " + b.to + "): " + done.filter((d) => d.date >= b.from && d.date <= b.to).length + " sessions done, target " + b.target + ", minimum " + b.floor + ".");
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

const foodLine = (e: FoodEntry) => e.name + (e.amount ? ", " + amountText(e.amount, e.unit) : "") + " (" + e.kcal + " kcal, " + (e.protein == null ? "?" : Math.round(e.protein)) + " g protein" + (e.estimated ? ", estimate" : "") + ")";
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
  const uses = new Map<string, number>();
  for (const e of Store.rows("food")) if (e.date >= addDays(today, -60)) uses.set(foodKey(e), (uses.get(foodKey(e)) || 0) + 1);
  const saved = Store.rows("foods").sort((a, b) => (uses.get("mine:" + b.id) || 0) - (uses.get("mine:" + a.id) || 0)).slice(0, 25);
  if (saved.length) L.push("Saved foods:", ...saved.map((f) => { const p = pickOf(f); return "- " + f.name + (f.brand ? " (" + f.brand + ")" : "") + tag("f:" + f.id.slice(0, 6)) + " per " + nice(f.per) + " " + f.unit + ": " + f.kcal + " kcal, " + (f.protein ?? "?") + " g protein" + (p.serving ? "; 1 " + p.serving.name + " = " + nice(p.serving.amount) + " " + f.unit : ""); }));
  const meals = Store.rows("meals").slice(0, 15);
  if (meals.length) L.push("Saved meals:", ...meals.map((m) => "- " + m.name + tag("m:" + m.id.slice(0, 6)) + " " + totals(m.items).kcal + " kcal: " + m.items.map((i) => i.name).join(", ").slice(0, 160)));
  const drunk = eaten.filter((e) => e.name === WATER).reduce((n, e) => n + (e.amount || 0), 0);
  if (drunk) L.push("Water today: " + drunk + " ml");
}

function theBody(L: string[], today: string) {
  const w = Store.weighIns();
  if (w.length) {
    const avg = [0, 7, 14, 28].map((n) => weekAverage(w, addDays(today, -n)));
    L.push("", "## Weight", "Last weigh-ins: " + w.slice(0, 10).map((x) => x.date + " " + num(x.kg)).join(", "),
      "7-day average now, 1, 2 and 4 weeks ago: " + avg.map((x) => (x ? x.avg.toFixed(1) : "none")).join(", ") + " kg");
  }
  const all = Store.checkResults(), bp = pressureAverage(all, today);
  if (all.length) L.push("", "## Results (newest first)", ...KINDS.flatMap((k) => { const mine = all.filter((c) => c.kind === k).slice(0, k === "sleep" ? 7 : 4); return mine.length ? ["- " + CHECKS[k].name + ": " + mine.map((c, i) => c.date + " " + resultText(c, i === 0) + pressureNote(c) + (c.note ? " (" + c.note + ")" : "")).join("; ")] : []; }));
  if (bp) L.push("Blood pressure average this week: " + bp.systolic + "/" + bp.diastolic + " over " + bp.n + " readings");
  const photos = Array.from(new Set(Store.rows("photos").map((p) => p.date))).sort();
  if (photos.length) L.push("Progress photos: taken on " + photos.length + (photos.length === 1 ? " day" : " days") + ", last on " + photos[photos.length - 1] + ". You can't see them. The Photos screen has a button that asks for a comment on two of them.");
  const best = Store.bestLifts(), lifts = Store.LIFTS.filter((l) => best[l.key]).map((l) => l.name + " " + num(best[l.key]!.kg) + " kg (" + localDay(best[l.key]!.recordedAt) + ")");
  if (lifts.length) L.push("Tested one-rep maxes: " + lifts.join(", "));
}

/** The last week from the watch, and what's normal for them. Activities are named by their
    kind: Garmin's own names can say where they were. */
function theWatch(L: string[], today: string) {
  if (Store.needsStage2()) return;
  if (!Garmin.isOn()) { L.push("", "No watch is connected, so any sleep figures above were typed in, and there are no steps or calories burned."); return; }
  const n0 = (n: number) => Math.round(n).toLocaleString("en-GB"), days = daysIn(addDays(today, -6), today).reverse().flatMap((d) => { const g = Garmin.dayOn(d); return g ? [{ d, g }] : []; });
  L.push("", "## From their Garmin watch");
  if (!days.length) L.push("Nothing in the last 7 days.");
  for (const { d, g } of days) L.push("- " + d + (d === today ? " (last night, and today so far)" : "") + ": " + [g.sleep_s && "slept " + metric("sleep").text(g.sleep_s / 3600) + (g.sleep_score ? " (score " + g.sleep_score + ")" : ""), g.hr_rest && "resting heart rate " + g.hr_rest, g.hrv && "HRV " + g.hrv + (g.hrv_status ? " (" + g.hrv_status + ")" : ""), g.stress && "stress " + g.stress, g.steps != null && n0(g.steps) + " steps", g.kcal_total && n0(g.kcal_total) + " kcal burned"].filter(Boolean).join(", "));
  const normal = METRICS.filter((m) => m.id !== "battery").flatMap((m) => { const v = usual(m, today); return v == null ? [] : [m.name + " " + m.text(v)]; });
  if (normal.length) L.push("Their usual, from the 4 weeks before today: " + normal.join(", ") + ".");
  const loose = Garmin.activities().filter((a) => a.date > addDays(today, -7) && !Garmin.workoutFor(a)).slice(0, 8).map((a) => a.date + " " + typeName(Garmin.figures(a).type) + ", " + activityText(Garmin.figures(a)));
  if (loose.length) L.push("Recorded by the watch but not in their history: " + loose.join("; "));
}
function theCheckIn(L: string[]) {
  if (Store.needsStage1() || Store.isPartial()) return;
  const r = Review.reviewFor(Review.latestReview());
  if (!Store.workoutsNewestFirst().some((w) => !w.legacy && w.completed)) return;
  L.push("", "## Weekly check-in, " + r.week + " to " + r.to, "The app suggested: " + r.advice.title + ". " + r.advice.why, r.chosen ? "They chose: " + r.chosen + "." : "They haven't chosen anything.");
}

const DAYS_BACK = 120;
function theTraining(L: string[], today: string) {
  const mine = Store.workoutsNewestFirst().filter((x) => Store.hasContent(x) && !x.legacy), recent = mine.slice(0, 14), open = mine.find((x) => x.date === today && !x.completed);
  if (open) L.push("", "In the gym now, not finished: " + open.title + ".");
  L.push("", "## Recent sessions (newest first)");
  if (!recent.length) L.push("None logged yet.");
  for (const x of recent) {
    const watch = Garmin.activitiesFor(x).map((a) => activityText(Garmin.figures(a))).filter(Boolean).join("; ");
    L.push("- " + dayDate(x.date) + " (" + x.date + ") " + x.title + (Store.isExtra(x) ? " (not in the plan)" : "") + (x.snapshot?.ease ? " (lighter day)" : "") + (x.completed ? "" : " (not finished)") + (x.minutes ? ", " + x.minutes + " min" : "") + (x.effort ? ", felt " + x.effort : "") + (watch ? ", watch: " + watch : "") + (x.notes ? ", note: " + JSON.stringify(x.notes.slice(0, 400)) : ""));
    for (const n of Store.exercisesIn(x)) {
      const notes = Store.setsOf(x.key, n).filter((e) => e.note.trim()).map((e) => "set " + (e.index + 1) + ": " + e.note.trim());
      L.push("  - " + n + ": " + setsText(Store.loggedSets(x, n), Store.loadOf(x, n)) + (notes.length ? " (noted: " + notes.join("; ").slice(0, 200) + ")" : ""));
    }
  }
  // How each lift has gone over the last few months, in a line each.
  const lines = Store.exerciseSeries().flatMap((s) => {
    const days = s.days.filter((d) => daysBetween(d.date, today) <= DAYS_BACK), by = s.load === "none" ? "amount" : "weight", tops = days.flatMap((d) => { const b = bestBy(by, d.sets); return b ? [{ date: d.date, set: b.set, value: b.value }] : []; });
    if (tops.length < 3) return [];
    const best = tops.reduce((a, b) => (b.value > a.value ? b : a)), text = (t: (typeof tops)[number]) => setsText([t.set], s.load) + " on " + t.date;
    return ["- " + s.name + ", " + tops.length + " times: first " + text(tops[0]) + ", latest " + text(tops[tops.length - 1]) + ", best " + text(best)];
  }).slice(0, 25);
  if (lines.length) L.push("", "## Each lift's top set, last " + DAYS_BACK + " days", ...lines);
  const stuck = stuckLifts(today);
  if (stuck.length) L.push("Main lifts that have stopped going up: " + stuck.map((x) => x.item.name + " (best " + setsText([x.best], x.load) + ", not beaten in " + x.sessions + " sessions since " + x.since + ")").join(", "));
}

export function buildContext(withIds = true): string {
  const today = todayDate(), L: string[] = [], tag: Tag = (id) => (withIds && id ? " [" + id + "]" : ""), now = new Date();
  L.push("Today is " + longDate(today) + " (" + today + "), " + String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0") + ".");
  // Training goes last: if this ever gets too long, the oldest sessions are what's cut off.
  if (Store.coachNotes().trim()) L.push("", "## About the person (their own notes)", Store.coachNotes().trim().slice(0, 4000));
  thePlan(L, today, tag);
  theFood(L, today, tag);
  theBody(L, today);
  theWatch(L, today);
  theCheckIn(L);
  if (withIds) L.push("", "## Their Today screen", homeParts().map((p) => p.name + tag(p.id) + (p.shown ? "" : " (hidden)")).join(", "));
  theTraining(L, today);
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
