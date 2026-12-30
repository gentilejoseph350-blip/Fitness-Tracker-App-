/* goal.ts — where you started, where you are now and where you're heading. One set of sums, so
   Insights, Progress and Plan always say the same. Pure functions. */
import type { Point } from "./charts";
import { addDays, dayDate, daysBetween } from "./dates";
import type { Plan } from "./plan";
import { weekAverage, type WeighIn } from "./training";

export interface Journey {
  /** Your first weigh-in that counts. */
  start: WeighIn | null;
  /** Your 7-day average, or your last weigh-in if that was longer ago. */
  now: { kg: number; date: string; average: boolean } | null;
  goal: number | null;
  /** How far along from the start to the goal, 0 to 1, and the kilos still to go. */
  share: number; left: number | null; there: boolean;
  /** Kilos a week over the last three weeks, or two if that's all there is. */
  aWeek: number | null;
  /** The day you'd get there at that pace, and what you'd weigh when the plan ends. */
  reach: string | null; atEnd: number | null; endsOn: string | null;
}
/** Under this a week and the scales are just bobbing about. */
const MOVING = 0.1;

/** `w` newest first, only the ones that count. `endsOn` = the last day of the plan. */
export function journeyOf(w: WeighIn[], goal: number | null, endsOn: string | null, today: string): Journey {
  const past = w.filter((x) => x.date <= today), start = past[past.length - 1] || null, avg = weekAverage(past, today), latest = past[0], now = avg ? { kg: avg.avg, date: today, average: avg.n > 1 } : latest ? { kg: latest.kg, date: latest.date, average: false } : null;
  const mean = (d: string) => { const a = weekAverage(past, d); return a && a.n >= 2 ? a.avg : null; }, end = mean(today), was = [3, 2].map((n) => ({ n, kg: mean(addDays(today, -7 * n)) })).find((x) => x.kg != null), aWeek = end != null && was ? (end - was.kg!) / was.n : null;
  const left = now && goal != null ? Math.abs(now.kg - goal) : null, there = left != null && left <= 0.5, all = start && goal != null ? goal - start.kg : 0;
  const share = there ? 1 : start && now && Math.abs(all) > 0.5 ? Math.min(1, Math.max(0, (now.kg - start.kg) / all)) : 0;
  const towards = aWeek != null && now && goal != null && !there && Math.abs(aWeek) >= MOVING && Math.sign(aWeek) === Math.sign(goal - now.kg), weeks = towards ? left! / Math.abs(aWeek!) : null;
  const toEnd = endsOn && endsOn > today ? daysBetween(today, endsOn) / 7 : null;
  return {
    start, now, goal, share, left, there, aWeek, endsOn,
    reach: weeks != null && weeks <= 104 ? addDays(today, Math.round(weeks * 7)) : null,
    // It wouldn't carry on past the goal.
    atEnd: towards && toEnd && now ? (weeks! <= toEnd ? goal : now.kg + aWeek! * toEnd) : null,
  };
}
/** Which way your weight has been going: null = too soon to say. */
export function headed(j: Journey): "towards" | "away" | "steady" | null {
  if (j.aWeek == null || j.goal == null || !j.now) return null;
  return Math.abs(j.aWeek) < MOVING ? "steady" : Math.sign(j.aWeek) === Math.sign(j.goal - j.now.kg) ? "towards" : "away";
}
/** What that comes to, in a sentence. Never a telling-off: a slow spell is only "steady". */
export function headingWords(j: Journey, today: string): string {
  const kg = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-GB") + " kg";
  if (j.goal == null) return "Set a goal weight in your plan and this shows how far you've come.";
  if (!j.start) return "Log your first weigh-in and your line starts here.";
  if (j.there) return "You're at your goal. The next bit is staying there.";
  if (j.aWeek == null) return "Your pace shows after two weeks of weigh-ins.";
  if (j.reach && (!j.endsOn || j.reach <= j.endsOn)) return "At this pace you'd get there around " + aboutWhen(j.reach, today) + (j.endsOn && j.endsOn > today ? ", before your plan ends." : ".");
  if (j.atEnd != null) return "At this pace you'd be about " + kg(Math.round(j.atEnd * 2) / 2) + " when your plan ends on " + dayDate(j.endsOn!) + (j.reach ? ", and at your goal around " + aboutWhen(j.reach, today) + "." : ".");
  if (j.reach) return "At this pace you'd get there around " + aboutWhen(j.reach, today) + ".";
  const way = headed(j);
  return way === "away" ? "Your weight has gone " + (j.aWeek! > 0 ? "up" : "down") + " by about " + kg(Math.abs(j.aWeek!)) + " a week lately. Your coach can help you work out why." : way === "towards" ? "It's going the right way, slowly." : "Your weight is steady just now.";
}

/** What's coming up in the plan: the next phase, the next measuring day, and the end once there's
    nothing before it. Soonest first. */
export interface Coming { date: string; what: "phase" | "measure" | "end"; text: string }
export function comingUp(plan: Plan, today: string): Coming[] {
  const phase = plan.phases.find((f) => f.from > today), measure = plan.checkins.find((c) => c.date > today);
  const out: Coming[] = [...(phase ? [{ date: phase.from, what: "phase" as const, text: phase.name + " starts" }] : []), ...(measure ? [{ date: measure.date, what: "measure" as const, text: "Measuring day" }] : [])];
  if (!phase && plan.endsOn > today) out.push({ date: plan.endsOn, what: "end", text: "Your plan ends" });
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The line from the start to where you're heading, as percentages across and down a box: what's
    behind you, and at this pace what's ahead. */
export interface Path { line: [number, number][]; ahead: [number, number] | null; goal: number | null; x: (d: string) => number; y: (kg: number) => number }
export function pathOf(all: Point[], j: Journey, from: string, to: string): Path {
  const points = all.filter((p, i) => p.date >= from || !all[i + 1] || all[i + 1].date >= from);   // one from before the first day is enough to start the line
  const end = j.reach && j.atEnd === j.goal && j.reach <= to ? { date: j.reach, value: j.goal! } : j.atEnd != null ? { date: to, value: j.atEnd } : null;
  const kilos = [...points.map((p) => p.value), ...(j.goal != null ? [j.goal] : []), ...(end ? [end.value] : [])], lo = Math.min(...kilos), hi = Math.max(...kilos);
  // Never zoomed in closer than 3 kg, so a day's water doesn't look like a cliff.
  const span = Math.max(3, hi - lo), top = (hi + lo) / 2 + span * 0.66, days = daysBetween(from, to) + 1, round = (n: number) => Math.round(n * 100) / 100;
  const x = (d: string) => round(Math.min(1, Math.max(0, (daysBetween(from, d) + 0.5) / days)) * 100), y = (kg: number) => round(((top - kg) / (span * 1.32)) * 100);
  return { line: points.map((p) => [x(p.date), y(p.value)]), ahead: end && [x(end.date), y(end.value)], goal: j.goal == null ? null : y(j.goal), x, y };
}
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "mid May": a day would sound surer than anyone could be. */
export function aboutWhen(d: string, today: string): string {
  const n = Number(d.slice(8)), part = n <= 10 ? "early" : n <= 20 ? "mid" : "late";
  return part + " " + MONTH[Number(d.slice(5, 7)) - 1] + (d.slice(0, 4) !== today.slice(0, 4) && daysBetween(today, d) > 200 ? " " + d.slice(0, 4) : "");
}
