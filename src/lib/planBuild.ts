/* planBuild.ts — turns a short description of a plan into a real one.

   The coach (or a form) says what the plan is in plain terms: phases in weeks, sessions with
   exercises, check-ins by week. This works out the dates, ids and weight steps, and refuses
   anything that doesn't add up or isn't safe. Pure functions. */
import { addDays, dayDate, isDate, mondayOf } from "./dates";
import { aWeek, daysText, newPlanProblem, oftenText, schemeText, weekOn, type Exercise, type Load, type Phase, type Plan, type PlanItem, type PlanSession, type SessionType, type Unit } from "./plan";

export interface SpecExercise { name: string; sets: number; min: number | null; max: number | null; unit: Unit; load: Load; per_side: boolean; note?: string }
/** `per_week` can be a half: 2.5 is five in two weeks. Cards from before weekly plans said it for
    two weeks instead, under the older names, and still have to work. */
export interface SpecSession { name: string; kind: SessionType; minutes: number; per_week?: number; per_fortnight?: number; days: number[]; legs: boolean; where?: string; note?: string; exercises: SpecExercise[] }
export interface PlanSpec {
  name: string; goal: string; goal_kg: number | null; starts_on: string;
  /** `ends_on` is only for a plan read out of a document that gives its own dates. */
  phases: ({ name: string; weeks: number; ends_on?: string; kcal: number; protein: number; fat: number | null; steps: number; aim: string } & SpecCount)[];
  sessions: SpecSession[];
  /** `on` is only for a plan read out of a document that gives the date itself. */
  checkins: { week: number; on?: string; items: string[] }[];
  rules: string[];
}

export interface SpecCount { sessions_a_week?: number; fewest_a_week?: number; sessions?: number; minimum?: number }
/** How many in two weeks, which is how a plan keeps it (see lib/plan.ts). */
const inTwo = (week: number | null | undefined, two: number | null | undefined) => (week != null ? Math.round(week * 2) : two || 0);
export const timesInTwo = (x: Pick<SpecSession, "per_week" | "per_fortnight">) => inTwo(x.per_week, x.per_fortnight);
export const countInTwo = (f: SpecCount) => { const target = inTwo(f.sessions_a_week, f.sessions); return { target, floor: Math.min(inTwo(f.fewest_a_week, f.minimum), target) }; };

/** "Upper A (heavy)" → "upper-a-heavy", made different from any already taken. */
export function slug(name: string, taken: Iterable<string> = []): string {
  const used = new Set(taken), base = name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "item";
  let out = base;
  for (let n = 2; used.has(out); n++) out = base + "-" + n;
  return out;
}

/** The weight to add once every set hits the top: 5 kg for legs, otherwise 2.5 kg. */
export const stepFor = (load: Load, legs: boolean | undefined) => (load === "none" ? 0 : legs && load === "kg" ? 5 : 2.5);
export function toExercise(e: SpecExercise, legs?: boolean): Exercise {
  const lo = e.min || null, hi = e.max || lo, note = e.note?.trim();
  return { name: e.name.trim(), sets: e.sets, min: lo ?? hi, max: hi, unit: e.unit, load: e.load, inc: stepFor(e.load, legs), ...(e.per_side ? { perSide: true } : {}), ...(note ? { note } : {}) };
}
export function toSession(x: SpecSession, taken: Iterable<string> = []): PlanSession {
  const items: PlanItem[] = [], days = Array.from(new Set(x.days)).sort();
  for (const e of x.exercises) items.push({ ...toExercise(e, x.legs), id: slug(e.name, items.map((i) => i.id)) });
  const where = x.where?.trim(), note = x.note?.trim();
  return { key: slug(x.name, taken), name: x.name.trim(), type: x.kind, minutes: x.minutes, perBlock: timesInTwo(x), ...(days.length && days.length < 7 ? { days } : {}), ...(x.legs ? { legs: true } : {}), ...(where ? { where } : {}), ...(note ? { note } : {}), items };
}

/** Weeks run Monday to Sunday, so a plan that starts on a Friday has a short first week, and every
    phase still ends on a Sunday. */
export function buildPlan(p: PlanSpec, id: string): Plan {
  const phases: Phase[] = [], sessions: PlanSession[] = [];
  let from = p.starts_on;
  for (const f of p.phases) {
    const to = isDate(f.ends_on) && f.ends_on >= from ? f.ends_on : addDays(mondayOf(from), Math.max(1, Math.round(f.weeks)) * 7 - 1);
    phases.push({ id: slug(f.name, phases.map((x) => x.id)), name: f.name.trim(), from, to, kcal: f.kcal, protein: f.protein, ...(f.fat ? { fat: f.fat } : {}), steps: f.steps, ...countInTwo(f), aim: f.aim.trim().replace(/\.$/, "") });
    from = addDays(to, 1);
  }
  for (const s of p.sessions) sessions.push(toSession(s, sessions.map((x) => x.key)));
  const endsOn = addDays(from, -1), byDate = new Map<string, string[]>();
  for (const c of p.checkins) {
    const end = isDate(c.on) && c.on >= p.starts_on ? c.on : addDays(mondayOf(p.starts_on), Math.max(1, c.week) * 7 - 1), date = end > endsOn ? endsOn : end;
    byDate.set(date, Array.from(new Set([...(byDate.get(date) || []), ...c.items.map((x) => x.trim()).filter(Boolean)])).slice(0, 12));
  }
  return {
    id, name: p.name.trim(), startsOn: p.starts_on, endsOn, goal: p.goal.trim(), ...(p.goal_kg ? { goalKg: p.goal_kg } : {}), phases, sessions,
    checkins: Array.from(byDate, ([date, items]) => ({ date, items })).filter((c) => c.items.length).sort((a, b) => (a.date < b.date ? -1 : 1)),
    rules: p.rules.map((r) => r.trim()).filter(Boolean).slice(0, 20),
  };
}

/** Why this description can't be used, or null. `anyStart` = it's a document's own start date, and
    you'll be asked when to begin. */
export function specProblem(p: PlanSpec, today: string, anyStart = false): string | null {
  if (!isDate(p.starts_on)) return "The start date doesn't make sense.";
  if (p.starts_on < addDays(today, -7) && !anyStart) return "The start date has already gone.";
  if (!p.phases.length || !p.sessions.length) return "The plan needs at least one phase and one session.";
  if (p.phases.some((f) => !(f.weeks >= 1 && f.weeks <= 52)) || p.phases.reduce((n, f) => n + f.weeks, 0) > 104) return "The phases need to be from 1 to 52 weeks each.";
  if (p.phases.some((f) => f.fat && f.protein * 4 + f.fat * 9 > f.kcal)) return "In one phase, protein and fat add up to more than the calories.";
  if (p.sessions.some((s) => !(s.minutes >= 5 && s.minutes <= 300) || !(timesInTwo(s) >= 0 && timesInTwo(s) <= 14) || s.days.some((d) => !(d >= 1 && d <= 7)))) return "One of the sessions has a number that doesn't look right.";
  return newPlanProblem(buildPlan(p, "00000000-0000-4000-8000-000000000000"));
}

/** The plan in words, for the card. */
export function describePlan(plan: Plan): { lines: string[]; more: { title: string; lines: string[] }[] } {
  return {
    lines: [
      plan.goal + (plan.goalKg ? " (" + plan.goalKg + " kg)" : ""),
      "Starts " + dayDate(plan.startsOn) + ", ends " + dayDate(plan.endsOn) + ": " + ((n) => n + (n === 1 ? " week" : " weeks"))(weekOn(plan, plan.endsOn)),
      ...plan.phases.map((f) => f.name + ", " + dayDate(f.from) + " to " + dayDate(f.to) + ": " + f.kcal.toLocaleString("en-GB") + " kcal, " + f.protein + " g protein, " + f.steps.toLocaleString("en-GB") + " steps, " + aWeek(f.target) + " sessions a week"),
    ],
    more: [
      ...plan.sessions.map((s) => ({ title: s.name + ", " + s.minutes + " min, " + oftenText(s.perBlock) + (s.days ? " (" + daysText(s.days) + ")" : ""), lines: s.items.length ? s.items.map((i) => i.name + ", " + schemeText(i)) : [s.note || "Log the time and how it felt."] })),
      ...(plan.checkins.length ? [{ title: plan.checkins.length + (plan.checkins.length === 1 ? " check-in" : " check-ins"), lines: plan.checkins.map((c) => dayDate(c.date) + ": " + c.items.join(", ")) }] : []),
      ...(plan.rules.length ? [{ title: "Rules", lines: plan.rules }] : []),
    ],
  };
}
