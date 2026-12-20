/* The OLD 40-week programme, read-only. It is loaded straight from data/programme.json
   (unchanged). Phase 2 replaces this with the current plan — nothing new should be built
   on this data. The database tables do not depend on it. */
import raw from "../../data/programme.json";

export type LiftKey = "squat" | "bench" | "deadlift" | "pullup";
export type Slot = "A" | "B" | "C" | "D" | "E";

export interface Segment {
  label?: string;
  sets: number | null;
  reps: string | null;
  kg: number | null;
  pct: number | null;
  kgRange: [number, number] | null;
  note?: string;
}
export interface WeekLift { segments: Segment[]; note?: string }
export interface Week {
  week: number; phase: number; mesocycle: string; label: string;
  isDeload: boolean; isTest: boolean;
  lifts: Partial<Record<LiftKey, WeekLift>>;
}
export interface Accessory { name: string; scheme: string; note?: string }
export interface Template {
  slot: Slot; name: string; focus: string; duration: number;
  mainLift: LiftKey | null; mainLiftName?: string;
  accessories?: Accessory[];
  conditioning?: { description: string; formats: string[] };
}
export interface Phase {
  id: number; name: string; subtitle: string; weekStart: number; weekEnd: number;
  targetMode: string; sessions: number; calories: string; retestWeek: number;
}
export interface LiftMeta { key: LiftKey; name: string; short: string; type: "barbell" | "addedload" }
export interface Programme {
  meta: { version: number; units: string; totalSessions: number; lifts: LiftMeta[]; slots: Slot[] };
  phases: Phase[];
  templates: Record<string, Record<Slot, Template>>;
  weeks: Week[];
}

export const P = raw as unknown as Programme;

/** Tag stored on every workout logged against this plan, so Phase 2 can tell them apart. */
export const PLAN_VERSION = "legacy-40wk";
export const SLOTS: Slot[] = ["A", "B", "C", "D", "E"];
export const LIFT_ORDER: LiftKey[] = ["squat", "bench", "deadlift", "pullup"];
export const TOTAL_WEEKS = P.weeks.length;

export function weekData(w: number): Week { return P.weeks[w - 1]; }
export function phaseById(id: number): Phase { return P.phases.filter((p) => p.id === id)[0]; }
export function template(phaseId: number, slot: Slot): Template { return P.templates[String(phaseId)][slot]; }

/** Plan session id, e.g. "w3-A" — unchanged from the old app. */
export function sid(week: number, slot: Slot): string { return "w" + week + "-" + slot; }
export function parseSid(id: string): { week: number; slot: Slot } | null {
  const m = /^w(\d+)-([A-E])$/.exec(id);
  if (!m) return null;
  const week = +m[1];
  if (week < 1 || week > TOTAL_WEEKS) return null;
  return { week, slot: m[2] as Slot };
}
export function slotForLift(liftKey: LiftKey): Slot {
  return ({ squat: "A", bench: "B", deadlift: "D", pullup: "E" } as const)[liftKey];
}
