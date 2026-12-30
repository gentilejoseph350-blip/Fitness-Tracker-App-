/* goal.ts — where you started, where you are now and where you're heading. One set of sums, so
   Insights, Progress and Plan always say the same. Pure functions. */
import { addDays, daysBetween } from "./dates";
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
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "mid May": a day would sound surer than anyone could be. */
export function aboutWhen(d: string, today: string): string {
  const n = Number(d.slice(8)), part = n <= 10 ? "early" : n <= 20 ? "mid" : "late";
  return part + " " + MONTH[Number(d.slice(5, 7)) - 1] + (d.slice(0, 4) !== today.slice(0, 4) && daysBetween(today, d) > 200 ? " " + d.slice(0, 4) : "");
}
