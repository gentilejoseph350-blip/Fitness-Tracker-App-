/* planRead.ts — a plan that Claude copied out of your own document, made into one the app can use.
   What the document doesn't say is never made up. Daily targets are carried over from the plan
   you're on, and said to be, or you're asked for them before the plan can be used. Pure functions. */
import { addDays, isDate } from "./dates";
import { phaseOn, type Phase, type Plan } from "./plan";
import { timesInTwo, toExercise, type PlanSpec, type SpecSession } from "./planBuild";
import { minutesFor } from "./training";

type Maybe = number | null;
/** What the server sends back (COPY_PLAN in server/tools.js). null = the document doesn't say. */
export interface PlanRead {
  found: boolean; name: string; goal: string; goal_kg: Maybe; starts_on: string;
  phases: { name: string; weeks: Maybe; ends_on: string; kcal: Maybe; protein: Maybe; fat: Maybe; steps: Maybe; sessions_a_week: Maybe; fewest_a_week: Maybe; aim: string }[];
  sessions: SpecSession[]; checkins: { week: Maybe; on: string; items: string[] }[]; rules: string[]; missing: string[];
}
export const NEEDS = [
  { key: "weeks", name: "How many weeks", least: 1, most: 52 }, { key: "kcal", name: "Calories a day", least: 1500, most: 6000 },
  { key: "protein", name: "Protein a day (g)", least: 40, most: 400 }, { key: "steps", name: "Steps a day", least: 1000, most: 40000 },
] as const;
export type Need = (typeof NEEDS)[number]["key"];
export type Typed = Partial<Record<Need, number>>;
export interface Draft { spec: PlanSpec; /** What has to be typed in before it can be used. */ needs: Need[]; /** Things to know about it, in words. */ says: string[] }

const list = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0] || "");
/** `start` = when to begin if it doesn't say. `now` = the plan you're on, for daily targets it leaves out. */
export function draftOf(read: PlanRead, start: string, now: Plan | null, typed: Typed = {}): Draft {
  const starts_on = isDate(read.starts_on) ? read.starts_on : start, mine: Phase | null = now && (phaseOn(now, start) || now.phases[now.phases.length - 1]);
  const needs = new Set<Need>(), kept = new Set<string>(), says: string[] = [], WORD = { kcal: "calories", protein: "protein", steps: "steps" };
  const target = (own: Maybe, key: "kcal" | "protein" | "steps", before: number | undefined): number => {
    if (own) return own;
    if (before) return before;   // the phase before said, and this one doesn't change it
    if (mine) { kept.add(WORD[key]); return mine[key]; }
    if (!typed[key]) needs.add(key);
    return typed[key] || 0;
  };
  const inAWeek = read.sessions.reduce((n, s) => n + timesInTwo(s), 0) / 2, phases: PlanSpec["phases"] = [];
  for (const f of read.phases) {
    const was = phases[phases.length - 1], dated = isDate(f.ends_on), weeks = f.weeks || typed.weeks || 0, a_week = f.sessions_a_week || inAWeek;
    if (!weeks && !dated) needs.add("weeks");
    phases.push({
      name: f.name.trim() || "Phase " + (phases.length + 1), weeks: weeks || 1, ...(dated ? { ends_on: f.ends_on } : {}), kcal: target(f.kcal, "kcal", was?.kcal), protein: target(f.protein, "protein", was?.protein), fat: f.fat,
      steps: target(f.steps, "steps", was?.steps), sessions_a_week: a_week, fewest_a_week: Math.min(f.fewest_a_week || Math.floor((a_week * 2) / 3), a_week), aim: f.aim.trim() || read.goal.trim() || "Follow the plan",
    });
  }
  let guessed = false;
  const sessions = read.sessions.map((s) => {
    if (s.minutes) return s;
    guessed = true;
    return { ...s, minutes: s.exercises.length ? minutesFor(s.exercises.map((e) => toExercise(e, s.legs))) : 45 };
  });
  if (kept.size) says.push("It doesn't say your " + list([...kept]) + ", so " + (kept.size > 1 || !kept.has("protein") ? "they're" : "it's") + " carried over from the plan you're on.");
  if (guessed) says.push("It doesn't say how long every session takes, so some times are estimates.");
  const gone = read.missing.map((m) => m.trim().replace(/\.$/, "").replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase())).filter(Boolean);
  if (gone.length) says.push("It leaves out " + list(gone) + ".");
  // A check-in with neither a week nor a date has nowhere to go.
  const checkins = read.checkins.flatMap((c) => (c.week || isDate(c.on) ? [{ week: c.week || 1, on: c.on, items: c.items }] : []));
  return { spec: { name: read.name.trim() || "My plan", goal: read.goal.trim() || read.name.trim() || "Follow the plan", goal_kg: read.goal_kg, starts_on, phases, sessions, checkins, rules: read.rules }, needs: NEEDS.map((n) => n.key).filter((k) => needs.has(k)), says };
}

/** The day to suggest starting on: the one you've already picked, a loaded plan's own first day if
    that's still to come, 1 January when it's close, or today. */
export function startToSuggest(today: string, picked: string | null, planStart: string | null): string {
  if (picked && picked > addDays(today, -7)) return picked;
  if (planStart && planStart > today) return planStart;
  const newYear = [Number(today.slice(0, 4)) + 1 + "-01-01", today.slice(0, 4) + "-01-01"].find((d) => d <= addDays(today, 14) && d > addDays(today, -7));
  return newYear || today;
}
