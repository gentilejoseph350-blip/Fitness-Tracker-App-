/* eating.ts — gathers how you've been eating over the last two weeks, and why your calorie target
   is what it is. What gets said about them is in lib/eating.ts and lib/calories.ts. */
import * as Store from "./store";
import { foodOn, targetsOn } from "./foodList";
import { foodIn, FULL_DAY_KCAL, lastKcalMove, steadyWeight, targetsFor } from "./figures";
import { factsFor, latestReview } from "./review";
import type { FoodEntry } from "./tables";
import { explain, purposeOf, targetNews, type TargetFacts, type Trend } from "../lib/calories";
import { isGreens, look, type EatenDay, type EatingFacts, type Look } from "../lib/eating";
import { foodKey, totals } from "../lib/food";
import { goalWeight, phaseOn } from "../lib/plan";
import { targetAdvice, type Advice } from "../lib/review";
import { addDays, daysBetween, mondayOf, weekday } from "../lib/dates";

/** How far back it looks, not counting today, which isn't finished. */
export const SPAN = 14;
const sum = (xs: FoodEntry[], of: (e: FoodEntry) => number | null) => xs.reduce((n, e) => n + (of(e) || 0), 0);
/** Your weight at the end of some weeks and at the start, or over fewer if that's all there is. */
function trend(to: string, weeks: number[]): Trend | null {
  const kg = steadyWeight(to);
  for (const w of weeks) { const was = kg != null ? steadyWeight(addDays(to, -Math.round(w * 7))) : null; if (was != null) return { kg: kg!, was, weeks: w }; }
  return null;
}
const goalOf = (today: string) => { const plan = Store.planOn(today), phase = plan && phaseOn(plan, today), goalKg = plan ? goalWeight(plan) : null; return { plan, phase, goalKg, purpose: phase ? purposeOf(phase, steadyWeight(today), goalKg) : null }; };

export function eatingFacts(today: string): EatingFacts {
  const days: EatenDay[] = [], aims: { kcal: number; protein: number }[] = [];
  let part = 0;
  for (let i = SPAN; i > 0; i--) {
    const date = addDays(today, -i), xs = foodOn(date), t = totals(xs), aim = targetsFor(date);
    if (t.kcal < FULL_DAY_KCAL) { if (t.kcal > 0) part++; continue; }
    const early = xs.filter((e) => e.meal === "breakfast" && e.kcal > 0);
    days.push({ date, kcal: t.kcal, protein: t.protein, weekend: weekday(date) > 5, greens: xs.some((e) => isGreens(e.name)), drinks: sum(xs.filter((e) => e.meal === "drinks"), (e) => e.kcal), breakfast: early.length ? sum(early, (e) => e.protein) : null });
    if (aim) aims.push({ kcal: aim.kcal, protein: aim.protein });
  }
  // Their best protein food: had at least twice lately, and mostly protein for its calories.
  const had = new Map<string, FoodEntry[]>();
  for (const e of Store.rows("food")) if (e.date >= addDays(today, -60) && (e.protein || 0) >= 15 && e.kcal <= (e.protein || 0) * 12) had.set(foodKey(e), [...(had.get(foodKey(e)) || []), e]);
  const best = Array.from(had.values()).filter((xs) => xs.length > 1).sort((a, b) => b.length - a.length)[0], last = best?.reduce((m, e) => (e.date > m.date ? e : m));
  const { goalKg, purpose } = goalOf(today), mean = (of: (a: { kcal: number; protein: number }) => number) => aims.reduce((n, a) => n + of(a), 0) / aims.length;
  return { span: SPAN, days, part, target: aims.length ? { kcal: mean((a) => a.kcal), protein: mean((a) => a.protein) } : null, helper: last ? { name: last.name.split(",")[0], protein: last.protein! } : null, purpose, goalKg, weight: trend(today, [3, 2]) };
}
let memo: { tick: number; today: string; look: Look } | null = null;
export function lookAt(today: string): Look {
  if (memo?.tick !== Store.getTick() || memo.today !== today) memo = { tick: Store.getTick(), today, look: look(eatingFacts(today)) };
  return memo.look;
}

// ---------------- the calorie target ----------------
export function targetFacts(today: string): TargetFacts | null {
  const { plan, phase, goalKg, purpose } = goalOf(today);
  if (!plan || !phase || !targetsOn(today)) return null;
  const moved = lastKcalMove(today), began = moved && plan.phases.find((p) => p.from === moved.on), next = plan.phases.find((p) => p.from > today && p.kcal !== phase.kcal), soon = next && daysBetween(today, next.from) <= 28;
  const now = trend(today, [3, 2]), food = now && foodIn(addDays(today, -Math.round(now.weeks * 7)), addDays(today, -1));
  return {
    today, kcal: phase.kcal, average: /average/i.test(phase.kcalNote || ""), purpose, moved: moved && { on: moved.on, was: moved.was, days: moved.days, phase: began?.name || null },
    next: next && soon ? { on: next.from, kcal: next.kcal, phase: next.name, purpose: purposeOf(next, steadyWeight(today), goalKg) } : null,
    before: moved && trend(addDays(moved.on, -1), [3, 2]), since: moved && moved.days >= 14 ? trend(today, [Math.min(moved.days / 7, 6)]) : null, now,
    eaten: now && food && food.days >= now.weeks * 7 * 0.6 ? food.kcal : null,
  };
}
export interface TargetNow { title: string; lines: string[]; news: string | null; /** Something to do about it, with what you can choose. */ advice: Advice | null }
export function targetNow(today: string): TargetNow | null {
  const f = targetFacts(today);
  if (!f) return null;
  // Not while only the phone's copy is open, or when you've put it away or answered it at the check-in.
  const quiet = Store.isPartial() || Store.needsStage1() || (Store.prefs().notNow.calories || "") > today || (Store.prefs().review?.week === latestReview() && !!Store.prefs().review?.did);
  const advice = quiet ? null : targetAdvice({ ...factsFor(mondayOf(today)), food: ((x) => (x?.days ? { days: x.days, kcal: x.kcal, protein: x.protein } : null))(foodIn(addDays(today, -SPAN), addDays(today, -1))) });
  return { ...explain(f), news: targetNews(f, f.next && daysBetween(today, f.next.on)), advice };
}
