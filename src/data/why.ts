/* why.ts — today's "why" line. The ones here are worked out from your own plan and figures. The
   general ones, and how they take turns, are in lib/why.ts. */
import * as Garmin from "./garmin";
import * as Store from "./store";
import { averageOf, burnedOn, daysIn, metric, usual } from "./figures";
import { hoursText } from "../lib/checkins";
import { addDays, dayDate, mondayOf, todayDate } from "../lib/dates";
import { goalWeight, phaseOn, schemeText, weekOf } from "../lib/plan";
import { isMainLift, weekAverage } from "../lib/training";
import { whyFor, type Why, type WhyFacts } from "../lib/why";

const n0 = (x: number) => Math.round(x).toLocaleString("en-GB"), n1 = (x: number) => String(Math.round(x * 10) / 10);
const short = (d: string) => dayDate(d).replace(/^\w+ /, "");

function ownLines(today: string, losing: boolean, kg: number | null): Why[] {
  const out: Why[] = [], add = (topic: Why["topic"], text: string) => out.push({ topic, text }), plan = Store.planOn(today), phase = plan && phaseOn(plan, today), week = plan && weekOf(plan, today);
  if (plan && phase && week) {
    const next = plan.phases.find((p) => p.from > today), then = next && weekOf(plan, addDays(mondayOf(next.from), next.from === mondayOf(next.from) ? 0 : 7)), item = plan.sessions.find((s) => s.key === Store.suggestion(today)?.key)?.items[0], eased = plan.sessions.some((s) => s.ease);
    if (eased) add("plan", "This week is lighter on purpose. Your body catches up on the work you've done, so you can push on again after it.");
    if (then && then.target > week.target) add("plan", "Your plan asks for " + week.target + " sessions a week until " + short(addDays(next!.from, -1)) + ", then " + then.target + ". Building up in steps is easier on your body than one big jump.");
    if (then && then.target < week.target) add("plan", "Your plan drops from " + week.target + " sessions a week to " + then.target + " on " + short(next!.from) + ". The easier spell is there on purpose.");
    if (week.floor && week.floor < week.target) add("plan", "Your target is " + week.target + " sessions a week and your minimum is " + week.floor + ". The minimum is for busy weeks, because keeping going matters more than any one session.");
    if (item && isMainLift(item) && item.min && item.max && item.min < item.max) add("training", schemeText(item) + " on " + item.name.toLowerCase() + " means staying at one weight until every set reaches " + item.max + ", then going up a little. It's the simplest way to keep getting stronger.");
    if (kg && phase.protein && phase.protein / kg >= 1.1 && phase.protein / kg <= 2.6) add("food", "Your protein target of " + n0(phase.protein) + " g is about " + n1(phase.protein / kg) + " g for each kilo you weigh. That much helps you keep muscle" + (losing ? " while you lose fat." : " and build more."));
    // Only from days the watch has in full, and only when it adds up to a sensible pace.
    const burned = daysIn(addDays(today, -14), addDays(today, -1)).map(burnedOn).filter((x): x is number => x != null), mean = burned.reduce((a, b) => a + b, 0) / (burned.length || 1), gap = mean - phase.kcal;
    if (losing && burned.length >= 7 && gap >= 200 && gap <= 1000) add("food", "Your watch says you burn about " + n0(Math.round(mean / 50) * 50) + " kcal a day. Eating " + n0(phase.kcal) + " leaves a gap of about " + n0(Math.round(gap / 50) * 50) + ", which is roughly " + n1((gap * 7) / 7700) + " kg a week.");
  }
  const hr = usual(metric("hr"), today), slept = averageOf(metric("sleep"), addDays(today, -28), addDays(today, -1));
  if (hr) add("recovery", "Your usual resting heart rate is " + Math.round(hr) + ". The app compares you with that and not with anyone else, because normal is different for everyone.");
  if (slept && slept.n >= 7) add("recovery", "You usually sleep " + hoursText(slept.value) + ". Your body does a lot of its repair in that time, so a steady bedtime is part of your training.");
  const w = Store.weighIns().filter((x) => x.date > addDays(today, -14) && x.date <= today).map((x) => x.kg), lo = Math.min(...w), hi = Math.max(...w);
  if (w.length >= 4 && hi - lo >= 0.8) add("weight", "Your weight has moved between " + n1(lo) + " and " + n1(hi) + " kg in two weeks. A lot of that is water and food, so go by the average and not by one morning.");
  return out;
}
/** Today's line, or null before there's any plan or anything logged to teach about. */
export function whyToday(today = todayDate()): Why | null {
  const plan = Store.planOn(today), now = weekAverage(Store.weighIns(), today), kg = now?.avg ?? null, goal = plan && goalWeight(plan), losing = goal != null && kg != null && kg - goal > 1;
  if (!plan && !Store.workoutsNewestFirst().length && !Store.rows("food").length) return null;
  const is = (t: string) => !!plan?.sessions.some((s) => s.type === t), facts: WhyFacts = {
    losing, lifts: is("weights") || !plan, swims: is("swim"), watch: !!Garmin.earliest(), pressure: Store.checkResults("blood_pressure").length > 0,
    drinks: Store.rows("food").some((e) => /\b(beer|lager|pints?|wine|cider|ale|stout|gin|vodka|rum|whisky|prosecco)\b/i.test(e.name)),
  };
  return whyFor(today, facts, ownLines(today, losing, kg));
}
