/* goal.ts — your own start, now and goal. The sums are in lib/goal.ts. */
import * as Store from "./store";
import type { Point } from "../lib/charts";
import { addDays, todayDate } from "../lib/dates";
import { journeyOf, type Journey } from "../lib/goal";
import { goalWeight } from "../lib/plan";
import { weekAverage } from "../lib/training";

/** From day one, or from the week before the plan began. Someone who's weighed in for years
    before that still starts where the plan did. */
export function journey(today = todayDate()): Journey {
  const now = Store.currentPlan(), plan = now?.plan || null, all = Store.weighIns(), from = plan && today >= plan.startsOn ? addDays(plan.startsOn, -7) : "", mine = all.filter((w) => w.date >= from);
  return journeyOf(mine.length ? mine : all.slice(0, 1), plan && goalWeight(plan), plan?.endsOn || null, today);
}
/** Your weight all the way from there, as a 7-day average for each weigh-in. */
export function weightLine(j: Journey, today = todayDate()): Point[] {
  const w = Store.weighIns();
  return j.start ? w.filter((x) => x.date >= j.start!.date && x.date <= today).reverse().map((x) => ({ date: x.date, value: weekAverage(w, x.date)!.avg })) : [];
}
