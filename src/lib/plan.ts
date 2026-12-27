/* plan.ts — the training plan as data. Pure functions, no saving.

   A plan is one document (loaded from a private file, stored in the database, never in
   this public repo). It is not edited in place: each edit is a dated PlanChange, and the
   plan for any day is the original plus every change that covers that day and hasn't been
   undone. So "from this date on" and "undo" both work, and nothing is ever overwritten. */
import { addDays, dayDate, daysBetween, isDate, weekday } from "./dates";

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
  perBlock: number;       // how many a fortnight; 0 = optional extra
  days?: number[];        // only on these weekdays (1 = Monday)
  legs?: boolean;         // not the day after a hard class
  where?: string; note?: string; items: PlanItem[]; stages?: Stage[]; stage?: number;
}
export interface Phase {
  id: string; name: string; from: string; to: string; kcal: number; kcalNote?: string; protein: number; steps: number;
  target: number; floor: number; aim: string;
}
export interface Plan {
  id: string; name: string; startsOn: string; endsOn: string; goal: string; goalKg?: number | null;
  phases: Phase[]; sessions: PlanSession[]; checkins: PlannedCheckIn[]; rules: string[];
}
export interface PlannedCheckIn { id?: string; date: string; items: string[] }

export type ChangeBody =
  | { kind: "set_exercise"; payload: { session: string; item: string; exercise: Exercise } }
  | { kind: "add_exercise"; payload: { session: string; id: string; exercise: Exercise } }
  | { kind: "remove_exercise"; payload: { session: string; item: string } }
  | { kind: "set_phase"; payload: { phase: string; fields: Partial<Pick<Phase, "kcal" | "protein" | "steps" | "target" | "floor">> } }
  | { kind: "set_stage"; payload: { session: string; stage: number } }
  | { kind: "set_goal"; payload: { goal: string; kg: number | null } }
  | { kind: "set_checkin"; payload: { id: string; date: string; items: string[] } }   // a new id adds one
  | { kind: "remove_checkin"; payload: { id: string } }
  | { kind: "move_session"; payload: { session: string; day: string } };              // just the one session
export type PlanChange = ChangeBody & {
  id: string; planId: string; from: string; to: string | null; summary: string; source: "app" | "chat";
  undoneAt: string | null; createdAt: string;
};

/** What a workout remembers about the plan on the day. */
export interface Snapshot {
  key: string; name: string; type: SessionType; minutes: number; phase: string | null;
  stage: string | null; items: PlanItem[];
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

export function planProblem(p: Partial<Plan> | null | undefined): string | null {
  if (!p || typeof p !== "object") return "That isn't a plan.";
  if (typeof p.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(p.id)) return "The plan has no id.";
  if (!p.name) return "The plan has no name.";
  if (!isDate(p.startsOn) || !isDate(p.endsOn) || p.endsOn < p.startsOn) return "The plan's start or end date is wrong.";
  if (!Array.isArray(p.phases) || !p.phases.length) return "The plan has no phases.";
  let next = p.startsOn;
  for (const f of p.phases) {
    if (!f.id || !f.name || !isDate(f.from) || !isDate(f.to)) return "A phase is missing its name or dates.";
    if (f.from !== next || f.to < f.from) return "Phase " + f.name + " doesn't follow on from the one before it.";
    for (const n of [f.kcal, f.protein, f.steps, f.target, f.floor]) if (typeof n !== "number" || !(n >= 0)) return "Phase " + f.name + " has a missing number.";
    next = addDays(f.to, 1);
  }
  if (addDays(p.endsOn, 1) !== next) return "The phases don't reach the plan's end date.";
  if (!Array.isArray(p.sessions) || !p.sessions.length) return "The plan has no sessions.";
  const keys = new Set<string>();
  for (const s of p.sessions) {
    if (typeof s.key !== "string" || !/^[a-z0-9-]+$/.test(s.key) || keys.has(s.key)) return "A session has a missing or repeated key.";
    keys.add(s.key);
    if (!s.name || !TYPES.includes(s.type)) return "Session " + s.key + " has no name or type.";
    if (typeof s.minutes !== "number" || typeof s.perBlock !== "number") return "Session " + s.name + " is missing its minutes or how often.";
    const ip = itemsProblem(s.items, s.name);
    if (ip) return ip;
    for (const st of s.stages || []) { const sp = itemsProblem(st.items, s.name + " (" + st.name + ")"); if (sp) return sp; }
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
  const s = plan.sessions.find((x) => x.key === c.payload.session);
  if (!s) return;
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

/** The plan as it stands on `date`. The most recent decision wins. */
export function planAt(plan: Plan, changes: PlanChange[], date: string): Plan {
  const live = changes.filter((c) => c.planId === plan.id && isLive(c, date)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  if (!live.length) return plan;
  const copy = structuredClone(plan);
  for (const c of live) applyChange(copy, c);
  return copy;
}

export function phaseOn(plan: Plan, date: string): Phase | null {
  return plan.phases.find((f) => f.from <= date && date <= f.to) || null;
}
export function weekOn(plan: Plan, date: string): number { return Math.floor(daysBetween(plan.startsOn, date) / 7) + 1; }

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
    stage: st?.name || null, items: [...(st?.items || []), ...s.items],
  });
}

// ---------------- two-week blocks ----------------
export interface Block { from: string; to: string; days: number; target: number; floor: number }
/** The two-week block `date` falls in. Blocks start with each phase, so a one-week phase
    (Christmas) is a one-week block with half the fortnight's numbers. */
export function blockOn(plan: Plan, date: string): Block | null {
  const f = phaseOn(plan, date);
  if (!f) return null;
  const from = addDays(f.from, Math.floor(daysBetween(f.from, date) / 14) * 14);
  const full = addDays(from, 13);
  const to = full < f.to ? full : f.to;
  const days = daysBetween(from, to) + 1;
  return { from, to, days, target: Math.round(f.target * days / 14), floor: Math.round(f.floor * days / 14) };
}
export function quota(s: PlanSession, b: Block): number { return Math.ceil(s.perBlock * b.days / 14); }

// ---------------- checking and describing a change ----------------
/** Why a change can't be made to `plan` (already planAt its date), or null if it's fine. */
export function changeProblem(plan: Plan, c: ChangeBody): string | null {
  if (c.kind === "set_phase") {
    if (!plan.phases.some((f) => f.id === c.payload.phase)) return "That phase isn't in your plan.";
    const v = Object.values(c.payload.fields);
    if (!v.length || v.some((n) => typeof n !== "number" || !Number.isInteger(n) || n < 0)) return "Targets must be whole numbers.";
    const { kcal } = c.payload.fields;
    if (kcal != null && (kcal < 1500 || kcal > 6000)) return "Calories must be between 1,500 and 6,000. For anything lower, speak to your GP or a dietitian.";
    return null;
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

const FIELD_TEXT: Record<string, string> = { kcal: "calories", protein: "protein (g)", steps: "steps", target: "sessions a fortnight", floor: "minimum sessions" };
export function describeChange(plan: Plan, c: ChangeBody): string {
  if (c.kind === "set_phase") {
    const f = plan.phases.find((x) => x.id === c.payload.phase);
    return (f?.name || "Phase") + ": " + Object.entries(c.payload.fields).map(([k, v]) => FIELD_TEXT[k] + " " + v.toLocaleString("en-GB")).join(", ");
  }
  if (c.kind === "set_goal") return "Goal: " + c.payload.goal.trim() + (c.payload.kg ? " (" + c.payload.kg + " kg)" : "");
  if (c.kind === "remove_checkin") return "Check-in on " + dayDate(plan.checkins.find((x) => x.id === c.payload.id)?.date || plan.startsOn) + ": removed";
  if (c.kind === "set_checkin") {
    const was = plan.checkins.find((x) => x.id === c.payload.id);
    return "Check-in " + (!was ? "added on " + dayDate(c.payload.date) : was.date === c.payload.date ? "on " + dayDate(was.date) : "moved from " + dayDate(was.date) + " to " + dayDate(c.payload.date)) + ": " + c.payload.items.join(", ");
  }
  const s = plan.sessions.find((x) => x.key === c.payload.session);
  const where = s ? s.name : c.payload.session;
  if (c.kind === "move_session") return where + ": moved to " + dayDate(c.payload.day);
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
