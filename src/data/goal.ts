/* goal.ts — your own start, now and goal. The sums are in lib/goal.ts. */
import * as Store from "./store";
import { addDays, todayDate } from "../lib/dates";
import { journeyOf, type Journey } from "../lib/goal";
import { goalWeight } from "../lib/plan";

/** From day one, or from the week before the plan began. Someone who's weighed in for years
    before that still starts where the plan did. */
export function journey(today = todayDate()): Journey {
  const now = Store.currentPlan(), plan = now?.plan || null, all = Store.weighIns(), from = plan && today >= plan.startsOn ? addDays(plan.startsOn, -7) : "", mine = all.filter((w) => w.date >= from);
  return journeyOf(mine.length ? mine : all.slice(0, 1), plan && goalWeight(plan), plan?.endsOn || null, today);
}
