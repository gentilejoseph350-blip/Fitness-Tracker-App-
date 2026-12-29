/* suggest.ts — gathers what the coach's suggestions go by, leaves out the ones you've put away
   and the one your weekly check-in is already making, and does what you choose. The rules are in
   lib/suggest.ts. */
import * as Store from "./store";
import { todaysCall } from "./call";
import { averageOf, foodIn, metric, musclesIn, sessionsIn, targetsFor, usual } from "./figures";
import { doIt, dueReview, factsFor, latestReview, reviewFor } from "./review";
import { pressureAverage, pressureLevel } from "../lib/checkins";
import { addDays, daysBetween, mondayOf, relativeDate, todayDate } from "../lib/dates";
import { MUSCLES, type Muscle } from "../lib/exercises";
import { isMainLift, num, setsText, weekAverage } from "../lib/training";
import { soundsSore, type Do } from "../lib/review";
import { suggestions, type SuggestFacts, type Suggestion } from "../lib/suggest";

/** The ones worth pointing out when nothing's worked them. */
const BIG: Muscle[] = ["quads", "hamstrings", "glutes", "chest", "lats", "upper_back", "shoulders"];

export function suggestFacts(today = todayDate()): SuggestFacts {
  const plan = Store.planOn(today), inPlan = !!plan && today >= plan.startsOn && today <= plan.endsOn, ago = (n: number) => addDays(today, -n), w = factsFor(mondayOf(ago(7)));
  const last = Store.workoutsNewestFirst().find((x) => x.completed && !x.legacy && x.date <= today && x.date >= Store.dayOne()), kg = (d: string) => { const a = weekAverage(Store.weighIns(), d); return a && a.n >= 2 ? a.avg : null; }, now = kg(today), before = kg(ago(14));
  const bp = pressureAverage(Store.checkResults("blood_pressure", true), today)   /* a fresh start doesn't clear a worrying reading */, level = bp && pressureLevel(bp.systolic, bp.diastolic);
  const sore = Store.workoutsNewestFirst().filter((x) => !x.legacy && x.date > ago(14) && x.date <= today && [x.notes, ...Store.workoutSets(x.key).map((e) => e.note)].some(soundsSore));
  const nights = averageOf(metric("sleep"), ago(6), today), steps = averageOf(metric("steps"), ago(7), ago(1)), food = foodIn(ago(7), ago(1)), aim = targetsFor(today), weighed = Store.weighIns()[0], shots = Store.rows("photos").reduce((m, p) => (p.date > m ? p.date : m), "");
  const muscles = musclesIn(ago(13), today), next = inPlan ? plan.sessions.find((x) => x.key === Store.suggestion(today)?.key) : undefined;
  const ready = next?.items.filter((i) => isMainLift(i) && i.load !== "none").flatMap((i) => { const t = Store.targetFor(i, null, today); return t.up && t.last ? [{ name: i.name, did: setsText(t.last.sets, i.load), next: (i.load === "added" ? "+" : "") + num(t.sets[0].weight) + " kg" + (i.load === "per_hand" ? " in each hand" : "") }] : []; })[0];
  return {
    call: todaysCall(today)?.call.word ?? null, plan: inPlan, eased: !!plan?.sessions.some((x) => x.ease),
    pressure: bp && (level === "high" || level === "very_high") ? { level, text: bp.systolic + "/" + bp.diastolic } : null,
    pain: sore.length ? { times: sore.length, last: sore[0].title + " " + relativeDate(sore[0].date, today) } : null,
    gap: last ? daysBetween(last.date, today) : null, hardWeeks: w.hardWeeks,
    sleep: nights && { hours: nights.value, nights: nights.n, usual: usual(metric("sleep"), ago(6)) },
    kg: now, losing: now != null && before != null ? (before - now) / 2 : null,
    food: food?.days ? { days: food.days, kcal: food.kcal, protein: food.protein } : null, targets: aim && { kcal: aim.kcal, protein: aim.protein, steps: aim.steps }, steps: steps && { a: steps.value, days: steps.n },
    stuck: w.stuck[0] || null, ready: ready || null,
    // A class or a swim has no sets to go by, so with one of those it can't be sure.
    quiet: muscles.total >= 30 && !muscles.blank.length ? ((m) => m && MUSCLES[m].name.toLowerCase())(BIG.find((m) => !muscles.sets[m])) || null : null,
    weighed: weighed && aim && daysBetween(weighed.date, today) <= 60 ? daysBetween(weighed.date, today) : null, photos: shots && daysBetween(shots, today) <= 200 ? daysBetween(shots, today) : null,
  };
}

let memo: { tick: number; today: string; all: Suggestion[] } | null = null;
/** What to suggest now, most important first. None while only the phone's own copy is open: it
    may not have everything these go by. */
export function suggestedNow(today = todayDate()): Suggestion[] {
  if (Store.isPartial() || Store.needsStage1()) return [];
  if (memo?.tick !== Store.getTick() || memo.today !== today) {
    const away = Store.prefs().notNow, week = latestReview(), check = dueReview() || Store.prefs().review?.week === week ? reviewFor(week).advice.id : "";
    // The check-in's names for the same thing. It says it better, with more to choose from.
    const said = new Set([check, ...(check === "missed" ? ["ease_back"] : check === "recovery" ? ["sleep", "deload"] : [])]);
    memo = { tick: Store.getTick(), today, all: sessionsIn("2000-01-01", today).length || Store.rows("food").length || Store.weighIns().length || Store.checkResults().length ? suggestions(suggestFacts(today)).filter((s) => !((away[s.id] || "") > today) && !said.has(s.id)) : [] };
  }
  return memo.all;
}
/** Hide one until that many days from now. Old ones are tidied away. */
export function putOff(id: string, days: number) {
  const today = todayDate(), was = Store.prefs().notNow;
  Store.setPrefs({ notNow: { ...Object.fromEntries(Object.entries(was).filter(([, d]) => d > today)), [id]: addDays(today, days) } });
}
export function bringBack(id: string) { const { [id]: _gone, ...rest } = Store.prefs().notNow; Store.setPrefs({ notNow: rest }); }
/** Do what it suggests. Gives back what happened, in words, and how to undo it. */
export function carryOut(id: string, choice: Do): { said: string; undo: () => void } {
  const { said, ids } = doIt(choice);
  putOff(id, 14);
  return { said, undo: () => { ids.forEach(Store.undoChange); bringBack(id); } };
}
