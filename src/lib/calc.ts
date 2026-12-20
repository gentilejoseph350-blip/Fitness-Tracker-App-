/* calc.ts — weight engine, ported line-for-line from the old js/calc.js.
   Resolves each session's prescribed segments into concrete kg, given the current 1RMs
   and rounding preference. Pure functions: no saving, no side effects.
   tests/calc.test.ts pins its output to numbers produced by the old code. */
import { P, type LiftKey, type Segment, type Phase } from "./programme";

export type OneRepMaxes = Record<LiftKey, number>;

export const LIFT_TYPE = {} as Record<LiftKey, "barbell" | "addedload">;
export const LIFT_NAME = {} as Record<LiftKey, string>;
P.meta.lifts.forEach((l) => { LIFT_TYPE[l.key] = l.type; LIFT_NAME[l.key] = l.name; });

export function roundTo(value: number, step: number): number {
  if (!step || step <= 0) step = 2.5;
  return Math.round(value / step) * step;
}

// Trim trailing .0 (122.5 -> "122.5", 120 -> "120")
export function fmtKg(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return "";
  return (Math.round(n * 100) / 100).toString();
}

export function phaseOfWeek(week: number): Phase {
  for (const ph of P.phases) if (week >= ph.weekStart && week <= ph.weekEnd) return ph;
  return P.phases[0];
}

export interface ResolvedSegment {
  label: string; sets: number | null; reps: string | null; pct: number | null; note: string | null;
  isRange: boolean; range: [number, number] | null; kg: number | null; computed: boolean;
  type: "barbell" | "addedload";
}

export function resolveSegment(seg: Segment, liftKey: LiftKey, oneRepMaxes: OneRepMaxes, step: number): ResolvedSegment {
  const out: ResolvedSegment = {
    label: seg.label || "work", sets: seg.sets, reps: seg.reps, pct: seg.pct, note: seg.note || null,
    isRange: false, range: null, kg: null, computed: false, type: LIFT_TYPE[liftKey],
  };
  if (seg.kgRange) { out.isRange = true; out.range = [seg.kgRange[0], seg.kgRange[1]]; return out; }
  if (seg.kg != null) { out.kg = seg.kg; return out; }
  if (seg.pct != null) {
    const oneRM = oneRepMaxes[liftKey];
    if (oneRM != null && !isNaN(oneRM)) { out.kg = roundTo(oneRM * seg.pct / 100, step); out.computed = true; }
    return out;
  }
  return out;
}

// "4×4", "1×AMRAP", "2×6"
export function schemeText(seg: { sets: number | null; reps: string | null }): string {
  if (seg.sets == null && seg.reps == null) return "";
  const sets = seg.sets == null ? "" : String(seg.sets);
  const reps = seg.reps == null ? "" : seg.reps;
  if (sets === "") return reps;
  return sets + "×" + reps;
}

export function weightText(r: ResolvedSegment): string | null {
  if (r.type === "addedload") {
    if (r.isRange && r.range) {
      if (r.range[0] === 0 && r.range[1] === 0) return "Bodyweight";
      return "BW +" + fmtKg(r.range[0]) + "–" + fmtKg(r.range[1]) + " kg";
    }
    if (r.kg != null) { if (r.kg === 0) return "Bodyweight"; return "BW +" + fmtKg(r.kg) + " kg"; }
    return null;
  }
  if (r.isRange && r.range) return fmtKg(r.range[0]) + "–" + fmtKg(r.range[1]) + " kg";
  if (r.kg != null) return fmtKg(r.kg) + " kg";
  return null;
}

export interface Headline { big: string; unit: string; sub: string; kind: "weight" | "range" | "bw" | "test" | "amrap" | "none" }

function headline(rsegs: ResolvedSegment[]): Headline {
  if (!rsegs.length) return { big: "—", unit: "", sub: "", kind: "none" };
  const head = rsegs[0];
  const addedload = head.type === "addedload";
  if (head.isRange && head.range) {
    if (addedload && head.range[0] === 0 && head.range[1] === 0) return { big: "BW", unit: "", sub: "", kind: "bw" };
    const pfx = addedload ? "+" : "";
    return { big: pfx + fmtKg(head.range[0]) + "–" + fmtKg(head.range[1]), unit: "kg", sub: "", kind: "range" };
  }
  if (head.kg != null) {
    if (addedload && head.kg === 0) return { big: "BW", unit: "", sub: "", kind: "bw" };
    return { big: (addedload ? "+" : "") + fmtKg(head.kg), unit: "kg", sub: "", kind: "weight" };
  }
  return { big: "—", unit: "", sub: "", kind: "none" };
}

function suggestedLogWeight(rsegs: ResolvedSegment[]): number | null {
  if (!rsegs.length) return null;
  const head = rsegs[0];
  if (head.kg != null) return head.kg;
  if (head.isRange && head.range) return Math.round(((head.range[0] + head.range[1]) / 2) * 100) / 100;
  return null;
}

export interface Target {
  week: number; lift: { key: LiftKey; name: string; type: "barbell" | "addedload" };
  isTest: boolean; isDeload: boolean; note: string | null; segments: ResolvedSegment[];
  headline: Headline; computed: boolean; hasOneRM: boolean; suggestedWeight: number | null;
}

export function targetFor(week: number, liftKey: LiftKey, oneRepMaxes: OneRepMaxes, step: number): Target | null {
  if (!liftKey) return null;
  const wk = P.weeks[week - 1];
  const lift = wk.lifts[liftKey];
  if (!lift) return null;
  const rsegs = (lift.segments || []).map((s) => resolveSegment(s, liftKey, oneRepMaxes, step));
  const isTest = wk.isTest || rsegs.length === 0;
  let head: Headline;
  if (isTest) head = { big: "TEST", unit: "", sub: "", kind: "test" };
  else if (rsegs.length && rsegs[0].reps === "AMRAP") { const h0 = headline(rsegs); head = { big: h0.big, unit: h0.unit, sub: "", kind: "amrap" }; }
  else head = headline(rsegs);
  return {
    week, lift: { key: liftKey, name: LIFT_NAME[liftKey], type: LIFT_TYPE[liftKey] },
    isTest, isDeload: !!wk.isDeload, note: lift.note || null, segments: rsegs, headline: head,
    computed: rsegs.some((s) => s.computed), hasOneRM: oneRepMaxes[liftKey] != null,
    suggestedWeight: suggestedLogWeight(rsegs),
  };
}

export interface SetRowTarget {
  segIndex: number; label: string; kg: number | null; isRange: boolean; rangeText: string | null;
  reps: string | null; count: number; start: number; addedload: boolean; pct: number | null; note: string | null;
}

/* One row per prescription line, each with its resolved weight and how many sets it has.
   `start` is the first global set number of that line (sets are numbered across lines). */
export function perSetTargets(t: Target): { rows: SetRowTarget[]; totalSets: number; topWeight: number | null } {
  const rows: SetRowTarget[] = [];
  let gi = 0; let top: number | null = null;
  (t.segments || []).forEach((s, idx) => {
    let kg: number | null = null, rangeText: string | null = null, isRange = false;
    if (s.isRange && s.range) { isRange = true; rangeText = weightText(s); kg = (s.range[0] + s.range[1]) / 2; }
    else if (s.kg != null) kg = s.kg;
    const count = s.sets || 1;
    rows.push({ segIndex: idx, label: s.label || "work", kg, isRange, rangeText, reps: s.reps, count,
      start: gi, addedload: t.lift.type === "addedload", pct: s.pct, note: s.note || null });
    if (kg != null && (top == null || kg > top)) top = kg;
    gi += count;
  });
  return { rows, totalSets: gi, topWeight: top };
}

/* Accessory weight estimates — guides only (the plan doesn't prescribe accessory loads). */
interface AccModel { anchor?: LiftKey; pct?: number; base?: number; inc?: number; kind: string; perHand?: boolean }
const ACCESSORY_MODELS: Record<string, AccModel> = {
  "Romanian Deadlift":        { anchor: "deadlift", pct: 0.60, inc: 2.5, kind: "barbell" },
  "Bulgarian Split Squat":    { base: 20, inc: 2.5, kind: "db", perHand: true },
  "Leg Curl":                 { base: 40, inc: 2.5, kind: "machine" },
  "Standing Calf Raise":      { base: 60, inc: 5, kind: "machine" },
  "Overhead Press":           { anchor: "bench", pct: 0.60, inc: 2.5, kind: "barbell" },
  "Incline DB Press":         { anchor: "bench", pct: 0.35, inc: 2.5, kind: "db", perHand: true },
  "Cable Lateral Raise":      { base: 10, inc: 1.25, kind: "cable", perHand: true },
  "Lateral Raise":            { base: 10, inc: 1.25, kind: "db", perHand: true },
  "Triceps Rope Pushdown":    { base: 25, inc: 2.5, kind: "cable" },
  "Front Squat or Leg Press": { anchor: "squat", pct: 0.70, inc: 2.5, kind: "barbell" },
  "Front Squat":              { anchor: "squat", pct: 0.70, inc: 2.5, kind: "barbell" },
  "Leg Press or Split Squat": { anchor: "squat", pct: 1.30, inc: 5, kind: "machine" },
  "Walking Lunge":            { base: 20, inc: 2.5, kind: "db", perHand: true },
  "Hip Thrust":               { anchor: "deadlift", pct: 0.80, inc: 5, kind: "barbell" },
  "Hanging Leg Raise":        { kind: "bw" },
  "Barbell Row":              { anchor: "deadlift", pct: 0.55, inc: 2.5, kind: "barbell" },
  "Barbell/Cable Row":        { anchor: "deadlift", pct: 0.55, inc: 2.5, kind: "barbell" },
  "Explosive Row (fast concentric)": { anchor: "deadlift", pct: 0.45, inc: 2.5, kind: "barbell" },
  "Face Pull":                { base: 20, inc: 1.25, kind: "cable" },
  "Face Pull + Curl superset":{ base: 15, inc: 1.25, kind: "cable" },
  "DB Bicep Curl":            { base: 12, inc: 1.25, kind: "db", perHand: true },
  "Rear Delt Fly":            { base: 8, inc: 1.25, kind: "db", perHand: true },
  "Box Jump or Jump Squat":   { kind: "plyo" },
  "Plyo Push-up or Med Ball Chest Pass": { kind: "plyo" },
  "Broad Jump":               { kind: "plyo" },
};

export type AccessoryEstimate = { kind: "bw" } | { kind: "plyo" } | { kind: "weight"; kg: number; perHand: boolean };

export function accessoryEstimate(name: string, week: number, oneRepMaxes: OneRepMaxes): AccessoryEstimate {
  const m = ACCESSORY_MODELS[name] || { base: 20, inc: 2.5, kind: "other" };
  if (m.kind === "bw") return { kind: "bw" };
  if (m.kind === "plyo") return { kind: "plyo" };
  const anchor = m.anchor ? ((oneRepMaxes[m.anchor] || 0) * (m.pct as number)) : (m.base || 0);
  const idx = (week - 1) % 5; // 0..4 within the 5-week block
  let val = idx === 4 ? anchor * 0.6 : anchor + (m.inc || 2.5) * idx;
  const rstep = (m.kind === "db" || m.kind === "cable") ? 1.25 : 2.5;
  val = Math.round(val / rstep) * rstep;
  if (val < 0) val = 0;
  return { kind: "weight", kg: val, perHand: !!m.perHand };
}
