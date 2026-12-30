/* insight.ts — gathers what today's and this week's insights go by. The rules are in lib/insight.ts. */
import * as Garmin from "./garmin";
import * as Store from "./store";
import { daysIn, eatenOn, FULL_DAY_KCAL, liftsIn, metric, minutesIn, musclesIn, musclesOf, sessionsIn, sleepOn, strengthSince, targetsFor, trendFor, usual } from "./figures";
import { addDays, daysBetween, mondayOf, todayDate } from "../lib/dates";
import { countSets, mostWorked, MUSCLES, type Muscle, type MuscleSets } from "../lib/exercises";
import { pickInsights, type Insight, type InsightFacts } from "../lib/insight";
import { aWeek, goalWeight, phaseOn, weekOf, type PlanSession } from "../lib/plan";
import { isMainLift, num, setsText, weekAverage } from "../lib/training";

/** The muscles a balanced week gets round to. */
const BIG: Muscle[] = ["quads", "hamstrings", "glutes", "chest", "lats", "upper_back", "shoulders"];
/** In words, with legs and back said as one when all of them are there. */
function names(ms: Muscle[]): string[] {
  const has = (xs: Muscle[]) => xs.every((x) => ms.includes(x)), legs: Muscle[] = ["quads", "hamstrings", "glutes"], back: Muscle[] = ["lats", "upper_back"], out: string[] = [];
  for (const m of ms) {
    const n = legs.includes(m) && has(legs) ? "legs" : back.includes(m) && has(back) ? "back" : MUSCLES[m].name.toLowerCase();
    if (!out.includes(n)) out.push(n);
  }
  return out;
}
const worksOf = (s: PlanSession | undefined): Muscle[] => (s?.items.length ? mostWorked(countSets(s.items.map((i) => ({ name: i.name, sets: i.sets }))).sets) : []);
const most = (sets: MuscleSets) => BIG.filter((m) => sets[m] >= 2).sort((a, b) => sets[b] - sets[a]);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** The average on days you trained and on days you didn't, once there are at least two of each. */
function split(days: { d: string; v: number }[]): { train: number; rest: number } | null {
  const on = days.filter((x) => sessionsIn(x.d, x.d).length), off = days.filter((x) => !sessionsIn(x.d, x.d).length);
  return on.length >= 2 && off.length >= 2 ? { train: mean(on.map((x) => x.v))!, rest: mean(off.map((x) => x.v))! } : null;
}

export function insightFacts(today = todayDate()): InsightFacts {
  const plan = Store.planOn(today), on = !!plan && today >= plan.startsOn && today <= plan.endsOn, monday = mondayOf(today), ago = (n: number) => addDays(today, -n), session = (key: string | null | undefined) => (key && plan ? plan.sessions.find((s) => s.key === key) : undefined);
  const done = sessionsIn(today, today), ahead = on ? Store.daysAhead(today) : [], now = done.length || !on ? undefined : session(ahead.find((d) => d.date === today)?.key), later = ahead.filter((d) => d.date > today && d.key), after = session(later[0]?.key), week = on ? weekOf(plan, today) : null, phase = on ? phaseOn(plan, today) : null;
  const before = musclesIn(ago(2), ago(1)), soFar = musclesIn(monday, today), item = now?.items.find((i) => isMainLift(i)), t = item && Store.targetFor(item, null, today), said = item && t?.last ? { did: setsText(t.last.sets, item.load), change: liftsIn(t.last.date, t.last.date).find((l) => l.name.toLowerCase() === item.name.toLowerCase())?.change ?? null } : null;
  // A class has no sets to count, so after one it can't be sure what's been missed.
  const untouched = soFar.blank.length || !soFar.total ? [] : BIG.filter((m) => !soFar.sets[m]), cover = [...(now ? [{ key: now.key, date: today }] : []), ...later].map((d) => ({ d, s: session(d.key), hits: worksOf(session(d.key)).filter((m) => untouched.includes(m)) })).find((x) => x.hits.length);
  const full = daysIn(ago(14), ago(1)).flatMap((d) => { const e = eatenOn(d); return e && e.kcal >= FULL_DAY_KCAL ? [{ d, e }] : []; }), aim = targetsFor(today), protein = split(full.map((x) => ({ d: x.d, v: x.e.protein }))), last = full.filter((x) => x.d >= ago(7)), aims = last.map((x) => targetsFor(x.d)?.kcal || 0);
  const steps = metric("steps"), walked = split(daysIn(ago(14), ago(1)).flatMap((d) => { const v = steps.on(d); return v != null && (Garmin.dayOn(d)?.hours ?? 24) >= 16 ? [{ d, v }] : []; }));
  const kg = (d: string) => { const a = weekAverage(Store.weighIns(), d); return a && a.n >= 2 ? a.avg : null; }, w1 = kg(today), w0 = kg(ago(21)), goal = plan && goalWeight(plan), lifts = w1 != null && w0 != null ? strengthSince(ago(28)).filter((l) => l.main && l.points.length > 1) : [];
  const at = phase && plan ? plan.phases.indexOf(plan.phases.find((f) => f.id === phase.id)!) : -1, was = at > 0 ? plan!.phases[at - 1] : null, then = at >= 0 ? plan!.phases[at + 1] : undefined;
  const max = metric("vo2"), fit = trendFor(max, today);
  const g = Garmin.dayOn(today), minutes = { now: minutesIn(sessionsIn(monday, today)), before: minutesIn(sessionsIn(addDays(monday, -7), ago(7))) };
  return {
    starts: plan && today < plan.startsOn ? { inDays: daysBetween(today, plan.startsOn), first: session(Store.suggestion(plan.startsOn)?.key)?.name || "" } : null,
    phase: phase && { name: phase.name, aim: phase.aim, day: daysBetween(phase.from, today) + 1, weeksLeft: Math.ceil((daysBetween(today, phase.to) + 1) / 7), kcal: phase.kcal, target: aWeek(phase.target), before: was && { name: was.name, kcal: was.kcal, target: aWeek(was.target) }, next: then ? { name: then.name, from: then.from, kcal: then.kcal, target: aWeek(then.target) } : null },
    next: now ? { name: now.name, type: now.type, works: names(worksOf(now)) } : null,
    done: done.map((w) => { const m = musclesOf([w]); return { title: w.title, minutes: Garmin.minutesFor(w)?.n ?? null, sets: m.total, works: names(mostWorked(m.sets)) }; }),
    after: after ? { name: after.name, date: later[0].date, works: names(worksOf(after)) } : null,
    week: week && { done: sessionsIn(week.first, week.to).length, target: week.target, daysLeft: daysBetween(today, week.to) },
    sleep: sleepOn(today), sleepUsual: usual(metric("sleep"), today), hr: g?.hr_rest ?? null, hrUsual: usual(metric("hr"), today),
    nights: daysIn(ago(6), today).map((d) => ({ date: d, hours: sleepOn(d), trained: sessionsIn(d, d).length > 0 })),
    lift: item && t && said ? { name: item.name, did: said.did, change: said.change, up: t.up, next: (item.load === "added" ? "+" : "") + num(t.sets[0]?.weight) + " kg" + (item.load === "per_hand" ? " in each hand" : "") } : null,
    tired: names(mostWorked(before.sets)), worked: names(most(soFar.sets)), untouched: names(untouched), covers: cover ? { name: cover.s!.name, date: cover.d.date, muscles: names(cover.hits) } : null,
    minutes: minutes.now && minutes.before ? minutes : null, protein: protein && aim?.protein ? { ...protein, target: aim.protein } : null,
    kcal: last.length && aims.every(Boolean) ? { mean: mean(last.map((x) => x.e.kcal))!, target: mean(aims)!, days: last.length } : null, steps: walked,
    vo2: fit?.by != null && fit.on >= ago(6) ? { now: max.text(fit.now), by: fit.by, moved: max.by(fit.by) } : null,
    trend: w1 != null && w0 != null ? { aWeek: (w1 - w0) / 3, losing: goal != null && w1 - goal > 0.5, lifts: lifts.length, up: lifts.filter((l) => l.change! >= -0.015).length } : null,
  };
}

let memo: { key: string; is: { day: Insight | null; week: Insight | null } } | null = null;
/** Worked out again whenever something's logged or the watch brings something new. */
export function insightsNow(today = todayDate()): { day: Insight | null; week: Insight | null } {
  const key = today + "|" + Store.getTick() + "|" + Garmin.getTick();
  if (memo?.key !== key) memo = { key, is: pickInsights(insightFacts(today), daysBetween("2026-01-01", today)) };
  return memo.is;
}
