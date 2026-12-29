/* plan.ts — the training plan as data. Pure functions, no saving.

   A plan is one document (loaded from a private file, stored in the database, never in
   this public repo). It is not edited in place: each edit is a dated PlanChange, and the
   plan for any day is the original plus every change that covers that day and hasn't been
   undone. So "from this date on" and "undo" both work, and nothing is ever overwritten. */
import { addDays, dayDate, daysBetween, isDate, mondayOf, weekday } from "./dates";

export type Unit = "reps" | "seconds" | "metres" | "widths" | "lengths";
export type Load = "kg" | "per_hand" | "added" | "none";
export type SessionType = "weights" | "class" | "swim" | "cardio";

export interface Exercise {
  name: string; sets: number; min: number | null; max: number | null; unit: Unit; load: Load;
  inc: number;            // kg to add once every set hits the top of the range
  perSide?: boolean; scheme?: string; note?: string;
}
export interface PlanItem extends Exercise { id: string; alts?: Exercise[] }
export interface Stage { from: number; to: number; name: string; moveOn?: string; note?: string; items: PlanItem[] }
export interface PlanSession {
  key: string; name: string; type: SessionType; minutes: number;
  perBlock: number;       // how many in TWO weeks (see "Monday to Sunday" below); 0 = optional extra
  days?: number[];        // only on these weekdays (1 = Monday)
  legs?: boolean;         // not the day after a hard class
  where?: string; note?: string; items: PlanItem[]; stages?: Stage[]; stage?: number;
  ease?: number;          // only on a lighter day: 0.9 = weights about 10% down
  cut?: boolean;          // only on a day it's been made shorter or lighter
}
export interface Phase {
  id: string; name: string; from: string; to: string; kcal: number; kcalNote?: string; protein: number; fat?: number; steps: number;
  target: number; floor: number; aim: string;   // target, floor = sessions in TWO weeks
}
export interface Plan {
  id: string; name: string; startsOn: string; endsOn: string; goal: string; goalKg?: number | null;
  phases: Phase[]; sessions: PlanSession[]; checkins: PlannedCheckIn[]; rules: string[];
  held?: Held[];          // weeks done again, so the week number doesn't run ahead
}
/** Everything from this day on happens this many days later than first planned. */
export interface Held { from: string; days: number }
export interface PlannedCheckIn { id?: string; date: string; items: string[] }

export type ChangeBody =
  | { kind: "set_exercise"; payload: { session: string; item: string; exercise: Exercise } }
  | { kind: "add_exercise"; payload: { session: string; id: string; exercise: Exercise } }
  | { kind: "remove_exercise"; payload: { session: string; item: string } }
  | { kind: "adjust_session"; payload: { session: string; minutes: number; ease: number; keep: { item: string; sets: number }[] } }   // one day only
  | { kind: "set_session"; payload: { session: string; fields: SessionFields } }
  | { kind: "add_session"; payload: { session: PlanSession } }
  | { kind: "remove_session"; payload: { session: string } }
  | { kind: "set_phase"; payload: { phase: string; fields: Partial<Pick<Phase, "kcal" | "protein" | "fat" | "steps" | "target" | "floor">> } }
  | { kind: "set_phases"; payload: { phases: Phase[]; shift?: Held } }                   // the whole list, past ones included; `shift` moves the check-ins with it
  | { kind: "set_rules"; payload: { rules: string[] } }
  | { kind: "set_stage"; payload: { session: string; stage: number } }
  | { kind: "set_goal"; payload: { goal: string; kg: number | null } }
  | { kind: "set_checkin"; payload: { id: string; date: string; items: string[] } }   // a new id adds one
  | { kind: "remove_checkin"; payload: { id: string } }
  | { kind: "move_session"; payload: { session: string; day: string } };              // just the one session
export type SessionFields = Partial<Pick<PlanSession, "name" | "minutes" | "perBlock" | "days" | "where" | "note">>;   // days: [] = any day
export type PlanChange = ChangeBody & {
  id: string; planId: string; from: string; to: string | null; summary: string; source: "app" | "chat";
  undoneAt: string | null; createdAt: string;
};

/** What a workout remembers about the plan on the day. */
export interface Snapshot {
  key: string; name: string; type: SessionType; minutes: number; phase: string | null;
  stage: string | null; items: PlanItem[]; ease?: number; cut?: boolean;
}

// ---------------- reading a plan file ----------------
const UNITS: Unit[] = ["reps", "seconds", "metres", "widths", "lengths"];
const LOADS: Load[] = ["kg", "per_hand", "added", "none"];
const TYPES: SessionType[] = ["weights", "class", "swim", "cardio"];

export function exerciseProblem(e: Partial<Exercise> | undefined): string | null {
  if (!e || typeof e.name !== "string" || !e.name.trim()) return "Give the exercise a name.";
  if (e.name.length > 80) return "That exercise name is too long.";
  if (!Number.isInteger(e.sets) || e.sets! < 1 || e.sets! > 12) return "Sets must be a whole number from 1 to 12.";
  for (const v of [e.min, e.max]) if (v != null && (!Number.isInteger(v) || v < 1 || v > 5000)) return "Reps must be a whole number.";
  if (e.min != null && e.max != null && e.min > e.max) return "The lower end of the range is above the upper end.";
  if (!UNITS.includes(e.unit as Unit)) return "Unknown unit for " + e.name + ".";
  if (!LOADS.includes(e.load as Load)) return "Unknown weight type for " + e.name + ".";
  if (typeof e.inc !== "number" || !(e.inc >= 0)) return "Unknown weight step for " + e.name + ".";
  return null;
}
function itemsProblem(items: unknown, where: string): string | null {
  if (!Array.isArray(items)) return where + " has no exercise list.";
  const names = new Set<string>();
  for (const it of items as PlanItem[]) {
    const p = exerciseProblem(it);
    if (p) return where + ": " + p;
    if (typeof it.id !== "string" || !/^[a-z0-9-]+$/.test(it.id)) return where + ": " + it.name + " has no usable id.";
    const n = it.name.toLowerCase();
    if (names.has(n)) return where + " lists " + it.name + " twice.";
    names.add(n);
    for (const a of it.alts || []) { const q = exerciseProblem(a); if (q) return where + ": " + q; }
  }
  return null;
}

function phasesProblem(phases: Phase[] | undefined, startsOn: string, endsOn: string): string | null {
  if (!Array.isArray(phases) || !phases.length) return "The plan has no phases.";
  let next = startsOn;
  for (const f of phases) {
    if (!f.id || !f.name || !isDate(f.from) || !isDate(f.to)) return "A phase is missing its name or dates.";
    if (f.from !== next || f.to < f.from) return "Phase " + f.name + " doesn't follow on from the one before it.";
    for (const n of [f.kcal, f.protein, f.steps, f.target, f.floor]) if (typeof n !== "number" || !(n >= 0)) return "Phase " + f.name + " has a missing number.";
    if (f.fat != null && !(typeof f.fat === "number" && f.fat >= 0)) return "Phase " + f.name + " has a missing number.";
    next = addDays(f.to, 1);
  }
  return addDays(endsOn, 1) === next ? null : "The phases don't reach the plan's end date.";
}
function sessionProblem(s: PlanSession): string | null {
  if (typeof s.key !== "string" || !/^[a-z0-9-]+$/.test(s.key)) return "A session has a missing or repeated key.";
  if (!s.name || !TYPES.includes(s.type)) return "Session " + s.key + " has no name or type.";
  if (typeof s.minutes !== "number" || typeof s.perBlock !== "number") return "Session " + s.name + " is missing its minutes or how often.";
  const ip = itemsProblem(s.items, s.name);
  if (ip) return ip;
  for (const st of s.stages || []) { const sp = itemsProblem(st.items, s.name + " (" + st.name + ")"); if (sp) return sp; }
  return null;
}

/** Limits for anything typed or proposed (a plan file is taken as it is). */
export const KCAL_MIN = 1500, KCAL_MAX = 6000;
const LOW_KCAL = "Calories must be between 1,500 and 6,000. For anything lower, speak to your GP or a dietitian.";
function unsafePhases(phases: Phase[]): string | null {
  for (const f of phases) {
    if (f.kcal < KCAL_MIN || f.kcal > KCAL_MAX) return LOW_KCAL;
    if (f.protein > 400 || f.steps > 60000 || f.target > 28 || f.floor > f.target) return "Phase " + f.name + " has a number that doesn't look right.";
  }
  return null;
}
/** The same checks for a whole new plan. */
export function newPlanProblem(p: Plan): string | null { return planProblem(p) || unsafePhases(p.phases); }

export function planProblem(p: Partial<Plan> | null | undefined): string | null {
  if (!p || typeof p !== "object") return "That isn't a plan.";
  if (typeof p.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(p.id)) return "The plan has no id.";
  if (!p.name) return "The plan has no name.";
  if (!isDate(p.startsOn) || !isDate(p.endsOn) || p.endsOn < p.startsOn) return "The plan's start or end date is wrong.";
  const ph = phasesProblem(p.phases, p.startsOn, p.endsOn);
  if (ph) return ph;
  if (!Array.isArray(p.sessions) || !p.sessions.length) return "The plan has no sessions.";
  const keys = new Set<string>();
  for (const s of p.sessions) {
    if (keys.has(s.key)) return "A session has a missing or repeated key.";
    keys.add(s.key);
    const sp = sessionProblem(s);
    if (sp) return sp;
  }
  if (!Array.isArray(p.checkins) || p.checkins.some((c) => !isDate(c.date) || !Array.isArray(c.items))) return "The check-ins are wrong.";
  if (!Array.isArray(p.rules)) return "The rules are missing.";
  return null;
}

/** Read a plan file. Throws a message a person can act on. */
export function parsePlanFile(text: string): Plan {
  let o: unknown;
  try { o = JSON.parse(text); } catch { throw new Error("That file isn't valid JSON."); }
  const f = o as { app?: string; kind?: string; plan?: Plan };
  if (f?.app === "training-ledger") throw new Error("That's a data export, not a plan. Use “Import from file” under Backup.");
  if (f?.app !== "fat2fit" || f.kind !== "plan") throw new Error("That isn't a FAT2FIT plan file.");
  const bad = planProblem(f.plan);
  if (bad) throw new Error(bad);
  return f.plan as Plan;
}

/** Plan files don't number their check-ins. Number them, so an edit can point at one. */
export function numbered(p: Plan): Plan { return { ...p, checkins: p.checkins.map((c, i) => ({ ...c, id: c.id || "c" + (i + 1) })) }; }

// ---------------- the plan on a given day ----------------
export function isLive(c: PlanChange, date: string): boolean {
  return !c.undoneAt && c.from <= date && (c.to == null || date <= c.to);
}
function itemLists(s: PlanSession): PlanItem[][] { return [s.items, ...(s.stages || []).map((x) => x.items)]; }

function applyChange(plan: Plan, c: ChangeBody): void {
  if (c.kind === "move_session") return;   // it changes when, not what: see training.ts
  if (c.kind === "set_goal") { plan.goal = c.payload.goal; plan.goalKg = c.payload.kg; return; }
  if (c.kind === "set_checkin" || c.kind === "remove_checkin") {
    plan.checkins = plan.checkins.filter((x) => x.id !== c.payload.id);
    if (c.kind === "set_checkin") plan.checkins.push({ ...c.payload });
    plan.checkins.sort((a, b) => (a.date < b.date ? -1 : 1));
    return;
  }
  if (c.kind === "set_phase") {
    const f = plan.phases.find((x) => x.id === c.payload.phase);
    if (f) Object.assign(f, c.payload.fields);
    return;
  }
  if (c.kind === "set_phases") {
    const { phases, shift } = c.payload;
    plan.phases = structuredClone(phases);
    plan.startsOn = plan.phases[0].from; plan.endsOn = plan.phases[plan.phases.length - 1].to;
    if (shift) {
      plan.held = [...(plan.held || []), shift];
      plan.checkins = plan.checkins.map((x) => (x.date >= shift.from ? { ...x, date: addDays(x.date, shift.days) } : x));
    }
    return;
  }
  if (c.kind === "set_rules") { plan.rules = [...c.payload.rules]; return; }
  if (c.kind === "add_session") { if (!plan.sessions.some((x) => x.key === c.payload.session.key)) plan.sessions.push(structuredClone(c.payload.session)); return; }
  if (c.kind === "remove_session") { plan.sessions = plan.sessions.filter((x) => x.key !== c.payload.session); return; }
  const s = plan.sessions.find((x) => x.key === c.payload.session);
  if (!s) return;
  if (c.kind === "set_session") {
    Object.assign(s, c.payload.fields);
    if (!s.days?.length) delete s.days;
    return;
  }
  if (c.kind === "adjust_session") {
    const { minutes, ease, keep } = c.payload, sets = new Map(keep.map((k) => [k.item, k.sets]));
    const cut = (items: PlanItem[]) => items.flatMap((i) => (sets.has(i.id) ? [{ ...i, sets: sets.get(i.id)! }] : []));
    s.items = cut(s.items);
    s.stages?.forEach((x) => { if (x.items.some((i) => sets.has(i.id))) x.items = cut(x.items); });
    s.minutes = minutes; s.cut = true;
    if (ease < 1) s.ease = ease; else delete s.ease;   // one day can be put back to full inside a lighter week
    return;
  }
  if (c.kind === "set_stage") { if (s.stages?.[c.payload.stage]) s.stage = c.payload.stage; return; }
  if (c.kind === "add_exercise") { s.items.push({ ...c.payload.exercise, id: c.payload.id }); return; }
  for (const list of itemLists(s)) {
    const i = list.findIndex((x) => x.id === c.payload.item);
    if (i === -1) continue;
    if (c.kind === "remove_exercise") { list.splice(i, 1); return; }
    const { id, alts, ...was } = list[i];
    const now = c.payload.exercise;
    // The one swapped out joins the alternatives, so swapping back is one tap.
    const others = [was as Exercise, ...(alts || [])].filter((a) => a.name.toLowerCase() !== now.name.toLowerCase());
    list[i] = { ...now, id, alts: others };
    return;
  }
}

/** The first plans had a rule to plan in two-week blocks. The app goes a week at a time now, so
    the rule says so too. What's saved stays as it was. */
const weekly = (rule: string) => rule.replace(/\bplan in (two|2)[- ]week blocks\b/i, "Plan a week at a time, Monday to Sunday");
/** The plan as it stands on `date`. The most recent decision wins. */
export function planAt(plan: Plan, changes: PlanChange[], date: string): Plan {
  const live = changes.filter((c) => c.planId === plan.id && isLive(c, date)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const now = live.length ? structuredClone(plan) : plan;
  for (const c of live) applyChange(now, c);
  const rules = now.rules.map(weekly);
  return rules.some((r, i) => r !== now.rules[i]) ? { ...now, rules } : now;
}

export function phaseOn(plan: Plan, date: string): Phase | null {
  return plan.phases.find((f) => f.from <= date && date <= f.to) || null;
}
/** Which week of the plan it is, Monday to Sunday. The first one can be a part week: a plan that
    starts on a Friday is in week 2 on the Monday. A week you did again doesn't count twice. */
export function weekOn(plan: Plan, date: string): number {
  const held = (plan.held || []).reduce((n, h) => n + (h.from <= date ? h.days : 0), 0);
  return daysBetween(mondayOf(plan.startsOn), mondayOf(date)) / 7 - Math.round(held / 7) + 1;
}
/** Where you are in the plan, said the same way on every screen and by the coach. */
export interface Programme { state: "before" | "on" | "after"; week: number; weeks: number; /** "Starts Fri 1 Jan", "Week 1 of 22", "Finished Sun 30 May" */ text: string; phase: Phase | null }
export function programme(plan: Plan, today: string): Programme {
  const weeks = weekOn(plan, plan.endsOn), state = today < plan.startsOn ? "before" : today > plan.endsOn ? "after" : "on", week = state === "before" ? 0 : state === "after" ? weeks : weekOn(plan, today);
  return { state, week, weeks, phase: phaseOn(plan, today), text: state === "before" ? "Starts " + dayDate(plan.startsOn) : state === "after" ? "Finished " + dayDate(plan.endsOn) : "Week " + week + " of " + weeks };
}
/** The weeks of the plan one phase covers: "Week 5", "Weeks 1 to 9". */
export function phaseWeeks(plan: Plan, f: Phase): string { const a = weekOn(plan, f.from), b = weekOn(plan, f.to); return a >= b ? "Week " + b : "Weeks " + a + " to " + b; }

// ---------------- starting it again from another day ----------------
/** The phase to begin with on that day: the one it falls in, or the next if that has under a week
    left. A plan that's over begins again at its first. */
export function phaseFrom(plan: Plan, day: string): Phase {
  const at = plan.phases.findIndex((f) => day <= f.to), f = plan.phases[Math.max(0, at)], next = plan.phases[at + 1];
  return at >= 0 && next && day > f.from && daysBetween(day, f.to) < 6 ? next : f;
}
/** The same plan, beginning on `startsOn` with that phase. The ones before it go. The rest move by
    whole weeks, so they still run Monday to Sunday. The check-ins move with them, and the plan's
    first one, where you measure your starting point, lands on the first day. */
export function restarted(plan: Plan, phase: string, startsOn: string, id: string): Plan {
  const { held: _held, ...rest } = plan, left = plan.phases.slice(Math.max(0, plan.phases.findIndex((f) => f.id === phase)));
  let by = Math.round(daysBetween(left[0].from, startsOn) / 7) * 7;
  while (addDays(left[0].to, by) < startsOn) by += 7;
  const phases = left.map((f, i) => ({ ...f, from: i ? addDays(f.from, by) : startsOn, to: addDays(f.to, by) })), endsOn = phases[phases.length - 1].to;
  const moved = plan.checkins.map((c) => ({ ...c, date: addDays(c.date, by) })), checkins = moved.filter((c) => c.date >= startsOn && c.date <= endsOn), start = moved.find((c) => c.date < startsOn);
  if (start && !checkins.some((c) => c.date === startsOn)) checkins.unshift({ ...start, date: startsOn });
  return { ...rest, id, startsOn, endsOn, phases, checkins };
}

/** Everything from today on, moved back by some days, to do what you missed again. The phase
    you're in carries on from today. Null if there's nothing to move. */
export function pushedBack(plan: Plan, today: string, days: number): ChangeBody | null {
  let at = plan.phases.findIndex((f) => f.from <= today && today <= f.to);
  if (at === -1 || plan.startsOn >= today) return null;
  const starting = plan.phases[at].from === today;   // a phase due to start today waits, and the one before carries on
  if (starting) at--;
  const f = plan.phases[at], used = plan.phases.map((x) => x.id);
  let id = f.id;
  for (let n = 2; used.includes(id); n++) id = f.id.replace(/-again\d*$/, "") + "-again" + (n > 2 ? n : "");
  const later = plan.phases.slice(at + 1).map((x) => ({ ...x, from: addDays(x.from, days), to: addDays(x.to, days) }));
  return { kind: "set_phases", payload: { shift: { from: today, days }, phases: [...plan.phases.slice(0, at), { ...f, to: addDays(today, -1) }, { ...f, id, from: today, to: addDays(f.to, days) }, ...later] } };
}

export function stageIndex(plan: Plan, s: PlanSession, date: string): number {
  if (!s.stages?.length) return -1;
  if (s.stage != null) return s.stage;
  const w = weekOn(plan, date);
  const i = s.stages.findIndex((x) => x.from <= w && w <= x.to);
  return i !== -1 ? i : w < s.stages[0].from ? 0 : s.stages.length - 1;
}

/** One session as planned on `date`. `plan` must already be planAt(…, date). */
export function snapshotOf(plan: Plan, key: string, date: string): Snapshot | null {
  const s = plan.sessions.find((x) => x.key === key);
  if (!s) return null;
  const st = s.stages?.[stageIndex(plan, s, date)];
  return structuredClone({
    key, name: s.name, type: s.type, minutes: s.minutes, phase: phaseOn(plan, date)?.name || null,
    stage: st?.name || null, items: [...(st?.items || []), ...s.items], ...(s.ease ? { ease: s.ease } : {}), ...(s.cut ? { cut: true } : {}),
  });
}

// ---------------- Monday to Sunday ----------------
/* Plans are saved with their numbers for two weeks (perBlock, target, floor), because the first
   ones were written that way. Everything on screen is a week, Monday to Sunday, so this is where
   one becomes the other. An odd number is fine: 3 in two weeks is one, then two. */
export interface Week { from: string; to: string; /** The first day of it that's in the plan. Sessions count from then on. */ first: string; days: number; target: number; floor: number }
/** The week that day is in, and how many sessions the plan asks for in it. When the plan starts
    or ends part-way through, or two phases share the week, it asks for its share. Null outside
    the plan. */
export function weekOf(plan: Plan, date: string): Week | null {
  if (!phaseOn(plan, date)) return null;
  const from = mondayOf(date), on = Array.from({ length: 7 }, (_, i) => phaseOn(plan, addDays(from, i))).filter((f): f is Phase => !!f);
  const share = (k: "target" | "floor") => on.reduce((n, f) => n + f[k] / 14, 0);
  return { from, to: addDays(from, 6), first: plan.startsOn > from ? plan.startsOn : from, days: on.length, target: Math.round(share("target") + 1e-9), floor: Math.floor(share("floor") + 1e-9) };
}
/** How many of one session a week asks for. With an odd number, the extra one is due when the
    week before didn't have it. */
export function quota(s: Pick<PlanSession, "perBlock">, w: Week, weekBefore = 0): number {
  const most = Math.ceil(s.perBlock * w.days / 14);
  return w.days === 7 && s.perBlock % 2 && weekBefore >= most ? most - 1 : most;
}
/** A number for two weeks, said as a week: "3", "2 or 3". */
export const aWeek = (inTwo: number) => (inTwo % 2 ? Math.floor(inTwo / 2) + " or " + Math.ceil(inTwo / 2) : String(inTwo / 2));

// ---------------- checking and describing a change ----------------
function fieldsProblem(s: Pick<PlanSession, "name" | "minutes" | "perBlock" | "days">): string | null {
  if (!s.name?.trim() || s.name.length > 60) return "Give the session a short name.";
  if (!Number.isInteger(s.minutes) || s.minutes < 5 || s.minutes > 300) return "Minutes must be from 5 to 300.";
  if (!Number.isInteger(s.perBlock) || s.perBlock < 0 || s.perBlock > 14) return "Times a week must be from 0 to 7.";
  return (s.days || []).every((d) => Number.isInteger(d) && d >= 1 && d <= 7) ? null : "One of those days doesn't make sense.";
}
/** Why a change can't be made to `plan` (already planAt its date), or null if it's fine. */
export function changeProblem(plan: Plan, c: ChangeBody): string | null {
  if (c.kind === "set_phase") {
    if (!plan.phases.some((f) => f.id === c.payload.phase)) return "That phase isn't in your plan.";
    const v = Object.values(c.payload.fields);
    if (!v.length || v.some((n) => typeof n !== "number" || !Number.isInteger(n) || n < 0)) return "Targets must be whole numbers.";
    const f = { ...plan.phases.find((x) => x.id === c.payload.phase)!, ...c.payload.fields };
    if (c.payload.fields.kcal != null && (f.kcal < KCAL_MIN || f.kcal > KCAL_MAX)) return LOW_KCAL;
    if (f.fat != null && f.protein * 4 + f.fat * 9 > f.kcal) return "That much protein and fat adds up to more than the calories.";
    return null;
  }
  if (c.kind === "set_phases") {
    const xs = c.payload.phases, last = xs[xs.length - 1];
    const { shift } = c.payload;
    if (shift && (!isDate(shift.from) || !Number.isInteger(shift.days) || shift.days < 1 || shift.days > 28)) return "Move the plan back by 1 to 28 days.";
    return (last ? phasesProblem(xs, xs[0].from, last.to) : "The plan needs at least one phase.") || unsafePhases(xs.filter((f) => !plan.phases.some((was) => was.kcal === f.kcal && was.protein === f.protein)));
  }
  if (c.kind === "set_rules") return c.payload.rules.length <= 20 && c.payload.rules.every((r) => r.trim() && r.length <= 300) ? null : "Keep it to 20 short rules.";
  if (c.kind === "add_session") {
    const x = c.payload.session;
    if (plan.sessions.some((y) => y.key === x.key || y.name.toLowerCase() === x.name.trim().toLowerCase())) return "There's already a session called " + x.name + ".";
    return sessionProblem(x) || fieldsProblem(x);
  }
  if (c.kind === "set_goal") {
    const { goal, kg } = c.payload;
    if (!goal.trim()) return "Write your goal first.";
    if (goal.length > 400) return "Keep the goal under 400 characters.";
    return kg == null || (kg >= 40 && kg <= 250) ? null : "The goal weight must be in kg, from 40 to 250.";
  }
  if (c.kind === "remove_checkin") return plan.checkins.some((x) => x.id === c.payload.id) ? null : "That check-in isn't in your plan any more.";
  if (c.kind === "set_checkin") {
    const { id, date, items } = c.payload;
    if (!isDate(date) || date < plan.startsOn || date > plan.endsOn) return "Pick a date inside your plan.";
    if (plan.checkins.some((x) => x.id !== id && x.date === date)) return "There's already a check-in that day.";
    return items.length && items.length <= 12 && items.every((x) => x.trim() && x.length <= 80) ? null : "Add at least one thing to check, one per line.";
  }
  const s = plan.sessions.find((x) => x.key === c.payload.session);
  if (!s) return "That session isn't in your plan.";
  if (c.kind === "remove_session") return plan.sessions.length > 1 ? null : "That's the only session in your plan. Add another first.";
  if (c.kind === "set_session") {
    const name = c.payload.fields.name?.trim().toLowerCase();
    if (name && plan.sessions.some((y) => y !== s && y.name.toLowerCase() === name)) return "There's already a session called " + c.payload.fields.name + ".";
    return Object.keys(c.payload.fields).length ? fieldsProblem({ ...s, ...c.payload.fields }) : "Nothing would change.";
  }
  if (c.kind === "adjust_session") {
    const { minutes, ease, keep } = c.payload, all = itemLists(s).flat();
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 300) return "Pick a time between 5 minutes and 5 hours.";
    if (!(ease >= 0.5 && ease <= 1)) return "That's not a sensible amount to ease off by.";
    return keep.every((k) => all.some((i) => i.id === k.item) && Number.isInteger(k.sets) && k.sets >= 1 && k.sets <= 12) && (keep.length || !all.length) ? null : "That exercise isn't in the session any more.";
  }
  if (c.kind === "move_session") {
    if (!isDate(c.payload.day) || c.payload.day > plan.endsOn) return "Pick a day inside your plan.";
    return !s.days || s.days.includes(weekday(c.payload.day)) ? null : s.name + " doesn't run on that day of the week.";
  }
  if (c.kind === "set_stage") return s.stages?.[c.payload.stage] ? null : "That stage isn't in your plan.";
  const lists = itemLists(s);
  if (c.kind === "add_exercise") {
    const p = exerciseProblem(c.payload.exercise);
    if (p) return p;
    return lists.some((l) => l.some((i) => i.name.toLowerCase() === c.payload.exercise.name.toLowerCase())) ? c.payload.exercise.name + " is already in that session." : null;
  }
  const list = lists.find((l) => l.some((i) => i.id === c.payload.item));
  if (!list) return "That exercise isn't in the session any more.";
  if (c.kind === "remove_exercise") return null;
  const e = c.payload.exercise, item = c.payload.item;
  const p = exerciseProblem(e);
  if (p) return p;
  return list.some((i) => i.id !== item && i.name.toLowerCase() === e.name.toLowerCase()) ? e.name + " is already in that session." : null;
}

const UNIT_TEXT: Record<Unit, string> = { reps: "", seconds: " s", metres: " m", widths: " widths", lengths: " lengths" };
/** "4 × 5–8", "3 × 8–10 each side", "4 × max minus 1" */
export function schemeText(e: Exercise): string {
  const range = e.scheme || (e.min == null && e.max == null ? "" : e.min == null || e.max == null || e.min === e.max ? String(e.max ?? e.min) : e.min + "–" + e.max);
  if (!range) return e.sets > 1 ? e.sets + " sets" : "";
  return e.sets + " × " + range + (e.scheme ? "" : UNIT_TEXT[e.unit]) + (e.perSide ? " each side" : "");
}
export function unitWord(u: Unit): string { return u === "seconds" ? "secs" : u; }

const DAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const daysText = (d: number[] | undefined) => (d?.length && d.length < 7 ? [...d].sort().map((x) => DAYS[x]).join(", ") : "any day");
/** "2 a week", "every other week", "optional" */
export const oftenText = (perBlock: number) => (!perBlock ? "optional" : perBlock === 1 ? "every other week" : aWeek(perBlock) + " a week");
const FIELD_TEXT: Record<string, string> = { kcal: "calories", protein: "protein (g)", fat: "fat (g)", steps: "steps", target: "sessions a week", floor: "minimum a week" };
export function describeChange(plan: Plan, c: ChangeBody): string {
  if (c.kind === "set_phase") {
    const f = plan.phases.find((x) => x.id === c.payload.phase);
    return (f?.name || "Phase") + ": " + Object.entries(c.payload.fields).map(([k, v]) => FIELD_TEXT[k] + " " + (k === "target" || k === "floor" ? aWeek(v) : v.toLocaleString("en-GB"))).join(", ");
  }
  if (c.kind === "set_phases" && c.payload.shift) {
    const { days, from } = c.payload.shift, xs = c.payload.phases;
    return "Plan moved back " + (days % 7 ? days + " days" : days === 7 ? "a week" : days / 7 + " weeks") + " from " + dayDate(from) + ". It now ends " + dayDate(xs[xs.length - 1].to);
  }
  if (c.kind === "set_phases") {
    const was = new Map(plan.phases.map((f) => [f.id, f])), now = c.payload.phases;
    const parts = now.flatMap((f) => { const o = was.get(f.id); return o && o.from === f.from && o.to === f.to && o.kcal === f.kcal && o.name === f.name ? [] : [f.name + " to " + dayDate(f.to) + ", " + f.kcal.toLocaleString("en-GB") + " kcal"]; });
    const gone = plan.phases.filter((f) => !now.some((x) => x.id === f.id)).map((f) => f.name + " removed");
    return "Phases: " + ([...parts, ...gone].join("; ") || "targets changed");
  }
  if (c.kind === "set_rules") return "Rules changed";
  if (c.kind === "add_session") { const x = c.payload.session; return "New session: " + x.name + ", " + x.minutes + " min, " + oftenText(x.perBlock) + (x.items.length ? ", " + x.items.length + " exercises" : ""); }
  if (c.kind === "set_goal") return "Goal: " + c.payload.goal.trim() + (c.payload.kg ? " (" + c.payload.kg + " kg)" : "");
  if (c.kind === "remove_checkin") return "Check-in on " + dayDate(plan.checkins.find((x) => x.id === c.payload.id)?.date || plan.startsOn) + ": removed";
  if (c.kind === "set_checkin") {
    const was = plan.checkins.find((x) => x.id === c.payload.id);
    return "Check-in " + (!was ? "added on " + dayDate(c.payload.date) : was.date === c.payload.date ? "on " + dayDate(was.date) : "moved from " + dayDate(was.date) + " to " + dayDate(c.payload.date)) + ": " + c.payload.items.join(", ");
  }
  const s = plan.sessions.find((x) => x.key === c.payload.session);
  const where = s ? s.name : c.payload.session;
  if (c.kind === "move_session") return where + ": moved to " + dayDate(c.payload.day);
  if (c.kind === "remove_session") return where + ": taken out of the plan";
  if (c.kind === "set_session") {
    const { name, minutes, perBlock, days, where: place, note } = c.payload.fields;
    return where + ": " + [name && name !== s?.name ? "now called " + name : "", minutes != null ? minutes + " min" : "", perBlock != null ? oftenText(perBlock) : "", days ? daysText(days) : "", place || "", note ? "note changed" : ""].filter(Boolean).join(", ");
  }
  if (c.kind === "adjust_session") return where + ": " + [c.payload.minutes < (s?.minutes || 0) ? "short version, " + c.payload.minutes + " min" : "", c.payload.ease < 1 ? "lighter weights" : ""].filter(Boolean).join(", ");
  if (c.kind === "set_stage") return where + ": use stage “" + (s?.stages?.[c.payload.stage]?.name || "?") + "”";
  if (c.kind === "add_exercise") return where + ": add " + c.payload.exercise.name + ", " + schemeText(c.payload.exercise);
  const item = s && itemLists(s).flat().find((i) => i.id === c.payload.item);
  const old = item?.name || "exercise";
  if (c.kind === "remove_exercise") return where + ": remove " + old;
  const e = c.payload.exercise;
  if (item && item.name.toLowerCase() === e.name.toLowerCase()) return where + ": " + e.name + " to " + schemeText(e);
  return where + ": " + old + " → " + e.name + ", " + schemeText(e);
}

/** The goal weight to draw on the chart: the one you set, or the one in your goal's own
    words ("92–93 kg" counts as 93, the end you reach first when losing). */
export function goalWeight(p: Plan): number | null {
  if (p.goalKg !== undefined) return p.goalKg;
  const m = /(\d{2,3}(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d{2,3}(?:\.\d+)?))?\s*kg\b/i.exec(p.goal);
  const kg = m && Number(m[2] || m[1]);
  return kg && kg >= 40 && kg <= 250 ? kg : null;
}
