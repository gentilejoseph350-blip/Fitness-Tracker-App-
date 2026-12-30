/* figures.ts — what a week, a month or the whole plan adds up to: sessions, lifts, weight, food,
   sleep. The dashboard, the weekly check-in, the coach and the pictures you share all use these,
   so they always agree. Averages only ever use days there are figures for, and say how many. */
import * as Garmin from "./garmin";
import * as Store from "./store";
import { addDays, dayDate, daysBetween, mondayOf, shortDate, todayDate, localDay } from "../lib/dates";
import { daily } from "../lib/charts";
import { hoursText } from "../lib/checkins";
import { countSets } from "../lib/exercises";
import { totals, type Totals } from "../lib/food";
import { phaseOn, weekOf, type Load, type Phase, type PlanItem } from "../lib/plan";
import { bestBy, isMainLift, stalledSince, weekAverage, type LoggedSet } from "../lib/training";
import { trendOf, type Trend } from "../lib/trend";
import { WHOLE_DAY } from "../lib/watch";

// ---------------- a week, a month, the plan ----------------
export type SpanKind = "week" | "month" | "plan";
/** `to` can be in the future, and `upTo` never is. */
export interface Period { kind: SpanKind; from: string; to: string; upTo: string; name: string; now: boolean }
const monthName = (d: string) => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));
const nextMonth = (first: string) => addDays(first, 32).slice(0, 8) + "01";
/** The later of that day and the day you started fresh: nothing from before then is ever added up. */
const since = (day: string) => { const first = Store.dayOne(); return first > day ? first : day; };
/** The first day there's anything at all for that counts, the old 40-week programme left out. */
export function firstDay(): string | null {
  const first = Store.dayOne();
  return [...Store.workoutsNewestFirst().filter((w) => !w.legacy).map((w) => w.date), ...Store.weighIns().map((w) => w.date), ...Store.rows("food").map((e) => e.date), ...Store.rows("days").map((d) => d.date), ...Store.checkResults().map((c) => c.date)].filter((d) => d >= first).reduce<string | null>((m, d) => (!m || d < m ? d : m), null);
}
export function periodOf(kind: SpanKind, day: string): Period {
  const today = todayDate(), made = (from: string, to: string, name: string): Period => ({ kind, from, to, upTo: to < today ? to : today, name, now: from <= today && today <= to });
  if (kind === "week") { const from = mondayOf(day), ago = daysBetween(from, mondayOf(today)) / 7; return made(from, addDays(from, 6), ago === 0 ? "This week" : ago === 1 ? "Last week" : shortDate(from) + " to " + shortDate(addDays(from, 6))); }
  if (kind === "month") { const from = day.slice(0, 8) + "01"; return made(from, addDays(nextMonth(from), -1), monthName(from)); }
  const plan = Store.planOn(today) || Store.basePlan();
  if (plan && plan.startsOn <= today) return made(since(plan.startsOn), plan.endsOn, plan.name);
  const first = firstDay();
  return made(first && first < today ? first : addDays(today, -6), today, plan ? "Before your plan" : "Everything so far");
}
/** The one before (-1) or after (1). The whole plan has neither. */
export function stepped(p: Period, by: 1 | -1): Period { return p.kind === "plan" ? p : periodOf(p.kind, by > 0 ? addDays(p.to, 1) : addDays(p.from, -1)); }
export const daysIn = (from: string, to: string) => Array.from({ length: Math.max(0, daysBetween(from, to) + 1) }, (_, i) => addDays(from, i));

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const known = <T>(xs: (T | null | undefined)[]) => xs.filter((x): x is T => x != null);

// ---------------- sessions ----------------
/** Finished sessions, oldest first. Ones that aren't in the plan count too; the old programme doesn't. */
export function sessionsIn(from: string, to: string): Store.Workout[] { const first = since(from); return Store.workoutsNewestFirst().filter((w) => w.completed && !w.legacy && w.date >= first && w.date <= to).reverse(); }
export const minutesIn = (ws: Store.Workout[]) => ws.reduce((n, w) => n + (Garmin.minutesFor(w)?.n || 0), 0);
const phaseFor = (d: string): Phase | null => { const p = Store.planOn(d); return p && phaseOn(p, d); };
/** How many sessions the plan asks for between those days (or its minimum): a whole number for
    each full week, the same one Today shows, and a day's share at a time for part of one. The
    plan is looked up week by week, as it was then. */
export function aimIn(from: string, to: string, which: "target" | "floor" = "target"): number {
  let n = 0;
  for (let first = since(from), d = first; d <= to;) {
    const monday = mondayOf(d), sunday = addDays(monday, 6), end = sunday < to ? sunday : to, plan = Store.planOn(d) || Store.planOn(end);
    const week = plan && (d === monday || (d === first && from <= monday)) && end === sunday && (weekOf(plan, d) || weekOf(plan, end));
    if (week) n += week[which];
    else if (plan) for (const x of daysIn(d, end)) n += (phaseOn(plan, x)?.[which] || 0) / 14;
    d = addDays(end, 1);
  }
  return Math.round(n * 10) / 10;
}
export const hoursAndMinutes = (min: number) => (min < 60 ? min + " min" : hoursText(min / 60));

// ---------------- lifts ----------------
/** `change` = how much stronger than the time before, as a share: 0.03 is 3% up. */
export interface LiftWas { name: string; load: Load; date: string; best: LoggedSet; change: number | null; record: boolean; main: boolean }
/** The most you could lift once, going by each day's best set. Pull-ups and dips count your own
    weight, so "3% stronger" means the same thing for them. */
function maxes(x: Store.Series) {
  return x.days.flatMap((d) => {
    const own = x.load === "added" ? Store.bodyweightOn(d.date) : 0;
    const best = own == null ? null : bestBy("e1rm", x.load === "added" ? d.sets.map((s) => ({ ...s, weight: s.weight ?? 0 })) : d.sets, own);
    return best ? [{ date: d.date, value: best.value + (own || 0), set: best.set, easy: d.easy, old: d.old }] : [];
  });
}
/** Every weighted lift you did between those days: your best set, how it compares with the time
    before, and whether it was a personal best. Main lifts in your plan first. */
export function liftsIn(from: string, to: string): LiftWas[] {
  const main = new Set(planLifts(to < todayDate() ? to : todayDate()).map((x) => x.item.name.toLowerCase())), won = new Set(personalBests().filter((b) => !b.tested && b.date >= from && b.date <= to).map((b) => b.name.toLowerCase()));
  return Store.exerciseSeries().flatMap((x): LiftWas[] => {
    if (x.unit !== "reps" || x.load === "none") return [];
    const all = maxes(x), mine = all.filter((d) => d.date >= from && d.date <= to && !d.old), hard = mine.filter((d) => !d.easy), use = hard.length ? hard : mine;
    if (!use.length) return [];
    const best = use.reduce((a, b) => (b.value > a.value ? b : a)), earlier = all.filter((d) => d.date < from), last = earlier.filter((d) => !d.easy && !d.old).pop() || (use.length > 1 && use[0] !== best ? use[0] : undefined);
    return [{ name: x.name, load: x.load, date: best.date, best: best.set, change: last ? best.value / last.value - 1 : null, record: won.has(x.name.toLowerCase()), main: main.has(x.name.toLowerCase()) }];
  }).sort((a, b) => Number(b.main) - Number(a.main));
}
/** How each weighted lift has gone since that day, one point for each session: the most you could
    lift once, worked out from your best set. Your plan's main lifts first, then whatever you've
    done most. Lighter days and the old programme are left out. */
export interface Strength { name: string; load: Load; main: boolean; points: { date: string; value: number; set: LoggedSet }[]; /** 0.05 = 5% stronger than at the start. */ change: number | null }
export function strengthSince(from: string, today = todayDate()): Strength[] {
  const first = since(from), order = planLifts(today).map((x) => x.item.name.toLowerCase());
  return Store.exerciseSeries().flatMap((x): Strength[] => {
    if (x.unit !== "reps" || x.load === "none") return [];
    const points = maxes(x).filter((d) => d.date >= first && d.date <= today && !d.easy && !d.old).map(({ date, value, set }) => ({ date, value, set })), last = points[points.length - 1];
    return last ? [{ name: x.name, load: x.load, main: order.includes(x.name.toLowerCase()), points, change: points.length > 1 ? last.value / points[0].value - 1 : null }] : [];
  }).sort((a, b) => Number(b.main) - Number(a.main) || (a.main ? order.indexOf(a.name.toLowerCase()) - order.indexOf(b.name.toLowerCase()) : b.points.length - a.points.length));
}
/** `before` is what it beat. `tested` is a one-rep max you typed in, not a logged set. */
export interface Best { name: string; load: Load; date: string; set: LoggedSet; before: { date: string; set: LoggedSet }; tested: boolean }
/** Every personal best, newest first: sets that beat every day before them, and tested one-rep
    maxes that beat the last ones. The first time you do or test a lift isn't one. It takes your whole history to know, so
    there are none while only the phone's own copy is open. */
export function personalBests(): Best[] {
  if (Store.isPartial()) return [];
  if (bests?.tick === Store.getTick()) return bests.all;
  const out: Best[] = [];
  for (const x of Store.exerciseSeries()) {
    if (x.unit !== "reps" || x.load === "none") continue;
    let top: ReturnType<typeof maxes>[number] | null = null;
    for (const d of maxes(x)) {
      if (top && !d.easy && !d.old && top.value < d.value * 0.999) out.push({ name: x.name, load: x.load, date: d.date, set: d.set, before: { date: top.date, set: top.set }, tested: false });
      if (!top || d.value > top.value) top = d;
    }
  }
  const named = (l: (typeof Store.LIFTS)[number]) => l.name.replace(/ \(.*/, "");
  for (const l of Store.LIFTS) {
    let top: { date: string; set: LoggedSet } | null = null;
    for (const r of Store.oneRepMaxHistory().filter((h) => h.lift === l.key).sort((a, b) => (a.recordedAt < b.recordedAt ? -1 : 1))) {
      if (top && r.kg <= top.set.weight!) continue;
      const now = { date: localDay(r.recordedAt), set: { weight: r.kg, amount: 1, effort: null } };
      const last = out[out.length - 1], again = !!top && last?.tested && last.date === now.date && last.name === named(l);   // a second go the same day
      if (top && !again) out.push({ name: named(l), load: l.key === "pullup" ? "added" : "kg", ...now, before: top, tested: true }); else if (again) last.set = now.set;
      top = now;
    }
  }
  bests = { tick: Store.getTick(), all: out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : Number(b.tested) - Number(a.tested))) };
  return bests.all;
}
let bests: { tick: number; all: Best[] } | null = null;
/** The personal bests in those days, each lift once: tested maxes, then your plan's main lifts, then the rest. */
export function bestsIn(from: string, to: string): Best[] {
  const order = liftsIn(from, to).map((l) => l.name), won = new Map<string, Best>(), rank = (b: Best) => (b.tested ? -1 : order.indexOf(b.name));
  for (const b of personalBests()) if (b.date >= from && b.date <= to && !won.has(b.name)) won.set(b.name, b);
  return [...won.values()].sort((a, b) => rank(a) - rank(b));
}
/** What you moved in those sessions, in kg: weight times reps, both hands counted. Your own
    weight is never part of it, not even on pull-ups. */
export function liftedIn(ws: Store.Workout[]): number {
  return ws.reduce((sum, w) => sum + Store.workoutSets(w.key).reduce((n, e) => n + (e.done && e.unit === "reps" ? Number(e.weight.replace(",", ".")) * Number(e.amount) * (Store.loadOf(w, e.exercise) === "per_hand" ? 2 : 1) || 0 : 0), 0), 0);
}
/** The main lifts in the plan, and which session each is in. */
export function planLifts(date: string): { session: string; sessionName: string; item: PlanItem }[] {
  return (Store.planOn(date)?.sessions || []).flatMap((s) => s.items.filter((i) => isMainLift(i)).map((item) => ({ session: s.key, sessionName: s.name, item })));
}
/** Main lifts that have stopped going up. */
export function stuckLifts(today: string) {
  const series = new Map(Store.exerciseSeries().map((x) => [x.name.toLowerCase(), x]));
  return planLifts(today).flatMap((l) => {
    const x = series.get(l.item.name.toLowerCase()), days = x ? maxes(x).filter((d) => !d.easy && !d.old && d.date <= today) : [], since = stalledSince(days, today);
    // A lift you've since given a new rep range is already being dealt with.
    const last = days[days.length - 1], then = last && Store.lastTime(l.item.name, null, last.date)?.planned;
    if (!since || (then && (then.min !== l.item.min || then.max !== l.item.max))) return [];
    const best = days.find((d) => d.date === since.since)!;
    return [{ ...l, load: x!.load, best: best.set, since: since.since, sessions: since.sessions, weeks: Math.max(3, Math.round(daysBetween(since.since, today) / 7)) }];
  });
}

// ---------------- muscles ----------------
export interface MusclesWas extends ReturnType<typeof countSets> { total: number; /** Sessions with no sets to go by, such as a class. */ blank: string[] }
/** Which muscles the sets you logged those days worked, an estimate from each exercise's name.
    Classes, swims and cardio have no sets to count, so they're listed instead of guessed at. */
export function musclesIn(from: string, to: string): MusclesWas { const first = since(from); return musclesOf(Store.workoutsNewestFirst().filter((x) => !x.legacy && x.date >= first && x.date <= to)); }
export function musclesOf(ws: Store.Workout[]): MusclesWas {
  const done: { name: string; sets: number }[] = [], blank: string[] = [];
  for (const w of ws) {
    const sets = w.type === "swim" ? [] : Store.workoutSets(w.key).filter((e) => e.done && ["reps", "seconds", "metres"].includes(e.unit));
    for (const name of new Set(sets.map((e) => e.exercise))) done.push({ name, sets: sets.filter((e) => e.exercise === name).length });
    if (!sets.length && w.completed) blank.push(w.title);
  }
  return { ...countSets(done), total: done.reduce((n, d) => n + d.sets, 0), blank };
}

// ---------------- weight ----------------
/** The 7-day average at the end of those days, and how far it's moved since `then` (the day
    before they start, unless you say otherwise). */
export function weightIn(from: string, upTo: string, then = addDays(from, -1)): { kg: number; change: number | null } | null {
  const w = Store.weighIns(), now = weekAverage(w, upTo);
  if (!now) return null;
  const first = [...w].reverse().find((x) => x.date >= from && x.date <= upTo), start = weekAverage(w, then) || (first && daysBetween(first.date, upTo) >= 7 ? weekAverage(w, addDays(first.date, 6)) : null);
  return { kg: now.avg, change: start ? now.avg - start.avg : null };
}

/** The 7-day average that day, if there were at least two weigh-ins in it: one on its own is too
    jumpy to go by. */
export function steadyWeight(day: string): number | null { const a = weekAverage(Store.weighIns(), day); return a && a.n >= 2 ? a.avg : null; }

// ---------------- food and calories burned ----------------
let eaten: { tick: number; days: Map<string, Totals> } | null = null;
function foodDays(): Map<string, Totals> {
  if (eaten?.tick === Store.getTick()) return eaten.days;
  const by = new Map<string, ReturnType<typeof Store.rows<"food">>>();
  for (const e of Store.rows("food")) { const xs = by.get(e.date); if (xs) xs.push(e); else by.set(e.date, [e]); }
  eaten = { tick: Store.getTick(), days: new Map(Array.from(by, ([d, xs]) => [d, totals(xs)])) };
  return eaten.days;
}
/** Under this, a day was probably only half written down, so it's left out of averages. */
export const FULL_DAY_KCAL = 1000;
export const eatenOn = (d: string) => { const t = foodDays().get(d); return t && t.kcal > 0 ? t : null; };
/** Calories burned that day, if the watch has the whole day. Today's are still going up. */
export const burnedOn = (d: string) => { const g = d < todayDate() ? Garmin.dayOn(d) : undefined; return g?.kcal_total && (g.hours || 0) >= WHOLE_DAY ? g.kcal_total : null; };
export interface FoodWas { days: number; kcal: number; protein: number; both: { days: number; eaten: number; burned: number } | null; burned: { days: number; kcal: number } | null; target: { kcal: number; protein: number } | null }
/** Averages for those days, today left out because it isn't over. */
export function foodIn(from: string, to: string): FoodWas | null {
  const days = daysIn(since(from), to).filter((d) => d < todayDate()), full = days.flatMap((d) => { const t = eatenOn(d); return t && t.kcal >= FULL_DAY_KCAL ? [{ d, t }] : []; });
  const burned = known(days.map(burnedOn)), both = full.filter((x) => burnedOn(x.d) != null), aims = known(days.map((d) => targetsFor(d)));
  if (!full.length && !burned.length) return null;
  return {
    days: full.length, kcal: mean(full.map((x) => x.t.kcal)) || 0, protein: mean(full.map((x) => x.t.protein)) || 0,
    both: both.length ? { days: both.length, eaten: mean(both.map((x) => x.t.kcal))!, burned: mean(both.map((x) => burnedOn(x.d)!))! } : null,
    burned: burned.length ? { days: burned.length, kcal: mean(burned)! } : null,
    target: aims.length ? { kcal: mean(aims.map((a) => a.kcal))!, protein: mean(aims.map((a) => a.protein))! } : null,
  };
}
let aims: { tick: number; by: Map<string, Phase | null> } | null = null;
/** The plan's targets that day, as the plan was then. */
export function targetsFor(d: string): Phase | null {
  if (aims?.tick !== Store.getTick()) aims = { tick: Store.getTick(), by: new Map() };
  if (!aims.by.has(d)) aims.by.set(d, phaseFor(d));
  return aims.by.get(d)!;
}
/** The last time the calorie target changed, whether you changed it or the plan moved on. */
export function lastKcalMove(today: string): { on: string; was: number; now: number; days: number } | null {
  const now = targetsFor(today)?.kcal;
  for (let d = today, was = now; was != null; d = addDays(d, -1)) { was = targetsFor(addDays(d, -1))?.kcal; if (was != null && was !== now) return { on: d, was, now: now!, days: daysBetween(d, today) }; }
  return null;
}

// ---------------- sleep and recovery ----------------
export interface Metric {
  id: string; name: string;
  /** What it means, in plain words. */
  about: string;
  on: (d: string) => number | null; text: (v: number) => string; axis?: (v: number) => string; least: number; good: 1 | -1 | 0;
  /** Any change smaller than this is only wobble, and how to say a bigger one: "25 min". */
  small: number; by: (v: number) => string;
  /** Today's isn't finished until midnight. */
  soFar?: boolean;
  /** Not measured every day, so the latest is the one that counts. */
  rare?: boolean;
}
const watch = (get: (g: NonNullable<ReturnType<typeof Garmin.dayOn>>) => number | undefined) => (d: string) => { const g = Garmin.dayOn(d); return (g && get(g)) ?? null; };
const whole = (v: number) => Math.round(v).toLocaleString("en-GB"), tenths = (v: number) => (Math.round(v * 10) / 10).toLocaleString("en-GB");
/** Hours asleep the night before: from the watch, or typed in at a check-in. */
export function sleepOn(d: string): number | null { const s = Garmin.dayOn(d)?.sleep_s; return s ? s / 3600 : Store.checkResults("sleep").find((c) => c.date === d)?.result.hours ?? null; }
export const METRICS: Metric[] = [
  { id: "sleep", name: "Sleep", about: "", on: sleepOn, text: hoursText, axis: (v) => Math.round(v * 10) / 10 + " h", least: 3, good: 1, small: 0.25, by: hoursText },
  { id: "hr", name: "Resting heart rate", about: "Lower than your usual is a good sign. Well above it can mean you're tired, stressed or getting ill.", on: watch((g) => g.hr_rest), text: (v) => whole(v) + " bpm", least: 10, good: -1, small: 1, by: whole },
  { id: "hrv", name: "HRV", about: "Heart rate variability: how much the gap between heartbeats changes while you sleep. Compare it with your own usual, not anyone else's. A drop can mean you haven't recovered.", on: watch((g) => g.hrv), text: (v) => whole(v) + " ms", least: 20, good: 1, small: 2, by: whole },
  { id: "vo2", name: "VO2 max", about: "How much oxygen your body can use when you work hard, so it's a good guide to how fit your heart and lungs are. Garmin estimates it from outdoor runs and brisk walks of 15 minutes or more, so it isn't there every day.", on: Garmin.vo2On, text: tenths, least: 5, good: 1, small: 0.5, by: tenths, rare: true },
  { id: "steps", name: "Steps", about: "", on: watch((g) => g.steps), text: whole, axis: (v) => (v >= 1000 ? Math.round(v / 100) / 10 + "k" : String(v)), least: 2000, good: 1, small: 300, by: whole, soFar: true },
  { id: "stress", name: "Stress", about: "Garmin's score out of 100, worked out from your heart rate. Up to 25 is resting, over 75 is high.", on: watch((g) => g.stress), text: whole, least: 20, good: -1, small: 1.5, by: whole, soFar: true },
  { id: "battery", name: "Body Battery", about: "Garmin's estimate of your energy, out of 100. This is each day's highest.", on: watch((g) => g.battery_high), text: whole, least: 30, good: 1, small: 2, by: whole, soFar: true },
];
/** The average between those days, and how many days it's from. */
export function averageOf(m: Metric, from: string, to: string): { value: number; n: number } | null { return average(m, since(from), to); }
function average(m: Metric, from: string, to: string) {
  const xs = known(daysIn(from, to).filter((d) => !m.soFar || d < todayDate()).map(m.on));
  return xs.length ? { value: mean(xs)!, n: xs.length } : null;
}
export const metric = (id: string) => METRICS.find((m) => m.id === id)!;
/** Your usual: the four weeks before that day, once there are 7 days to go on. What's normal for
    your body doesn't start again when a plan does, so this is the one thing that looks further
    back than day one. */
export function usual(m: Metric, day: string): number | null { const a = average(m, addDays(day, -28), addDays(day, -1)); return a && a.n >= 7 ? a.value : null; }

/** The day your progress counts from: your plan's first day, or the day you started fresh if
    that's later. With no plan under way it's the first day there's anything for. */
export const startDay = (today = todayDate()) => periodOf("plan", today).from;
/** One figure from your first week to now. */
export function trendFor(m: Metric, today = todayDate()): Trend | null {
  return trendOf(daysIn(startDay(today), today).flatMap((d) => { const v = m.soFar && d === today ? null : m.on(d); return v == null ? [] : [{ date: d, value: v }]; }), m.rare);
}
/** The same for one of a body scan's figures, counting any from the week before you started, so a
    scan taken to begin with is where it starts. If they're all older, it's the last one. */
export function scanTrend(key: string, today = todayDate()): Trend | null {
  const all = daily(Store.checkResults("body_scan").flatMap((c) => (c.result[key] == null || c.date > today ? [] : [{ date: c.date, value: c.result[key] }]))), mine = all.filter((p) => p.date >= addDays(startDay(today), -7));
  return trendOf(mine.length ? mine : all.slice(-1), true);
}

/** One point a week, on each Monday, for long stretches where one a day would be a scribble. */
export function weekly(from: string, to: string, on: (d: string) => number | null): { date: string; value: number }[] {
  const out: { date: string; value: number }[] = [];
  from = since(from);
  for (let m = mondayOf(from); m <= to; m = addDays(m, 7)) { const v = mean(known(daysIn(m < from ? from : m, addDays(m, 6) < to ? addDays(m, 6) : to).map(on))); if (v != null) out.push({ date: m, value: v }); }
  return out;
}
export const spanText = (p: Period) => dayDate(p.from) + " to " + (p.now && p.kind !== "plan" ? "today" : dayDate(p.upTo));
