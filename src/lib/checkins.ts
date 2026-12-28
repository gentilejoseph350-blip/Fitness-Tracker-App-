/* checkins.ts — results you fill in at a check-in: what each one holds, how it's checked,
   and what a blood pressure reading means. Pure functions. */
import { addDays } from "./dates";

export type CheckKind = "body_scan" | "row" | "swim_test" | "blood_pressure" | "sleep";
export interface CheckResult { id: string; kind: CheckKind; date: string; result: Record<string, number>; note: string; createdAt: string }

interface Field { key: string; label: string; unit: string; min: number; max: number; whole?: boolean; time?: boolean; optional?: boolean }
export const CHECKS: Record<CheckKind, { name: string; hint: string; fields: Field[] }> = {
  body_scan: { name: "Body scan", hint: "Copy the figures from the scan sheet. Leave out any it doesn't show.", fields: [
    { key: "weight_kg", label: "Weight", unit: "kg", min: 30, max: 300, optional: true },
    { key: "body_fat_pct", label: "Body fat", unit: "%", min: 2, max: 70, optional: true },
    { key: "muscle_kg", label: "Skeletal muscle", unit: "kg", min: 10, max: 100, optional: true },
    { key: "fat_kg", label: "Body fat mass", unit: "kg", min: 1, max: 200, optional: true },
  ] },
  row: { name: "Row", hint: "Time as minutes and seconds, like 7:42.", fields: [
    { key: "metres", label: "Distance", unit: "m", min: 100, max: 50000, whole: true },
    { key: "seconds", label: "Time", unit: "min:sec", min: 10, max: 36000, time: true },
  ] },
  swim_test: { name: "Swim test", hint: "How far you swam without stopping.", fields: [
    { key: "metres", label: "Distance", unit: "m", min: 1, max: 20000, whole: true },
    { key: "seconds", label: "Time", unit: "min:sec", min: 1, max: 36000, time: true, optional: true },
  ] },
  blood_pressure: { name: "Blood pressure", hint: "Sit still for 5 minutes first. The top number is the bigger one.", fields: [
    { key: "systolic", label: "Top number", unit: "mmHg", min: 60, max: 260, whole: true },
    { key: "diastolic", label: "Bottom number", unit: "mmHg", min: 30, max: 160, whole: true },
    { key: "pulse", label: "Pulse", unit: "bpm", min: 25, max: 230, whole: true, optional: true },
  ] },
  sleep: { name: "Sleep", hint: "The night before this date.", fields: [
    { key: "hours", label: "Time asleep", unit: "hours", min: 0, max: 20 },
  ] },
};
export const KINDS = Object.keys(CHECKS) as CheckKind[];
export const isCheckKind = (k: unknown): k is CheckKind => KINDS.includes(k as CheckKind);

/** "7:42" or "7:42.5" → seconds. A plain number isn't accepted: 7 could be minutes or seconds. */
export function readTime(text: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d(?:\.\d)?)$/.exec(text.trim());
  return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
}
export function timeText(s: number): string {
  const tenths = Math.round(s * 10), h = Math.floor(tenths / 36000), m = Math.floor((tenths % 36000) / 600), sec = (tenths % 600) / 10;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + (sec < 10 ? "0" : "") + sec;
}

/** Turn what was typed into numbers, or say what's wrong. Never changes a value quietly. */
export function readResult(kind: CheckKind, typed: Record<string, string>): { result: Record<string, number> } | { problem: string } {
  const result: Record<string, number> = {};
  for (const f of CHECKS[kind].fields) {
    const t = (typed[f.key] || "").trim();
    if (!t) { if (f.optional) continue; return { problem: "Fill in the " + f.label.toLowerCase() + "." }; }
    const n = f.time ? readTime(t) : /^\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : null;
    if (n == null) return { problem: f.time ? "Write the time as minutes and seconds, like 7:42." : f.label + " must be a number." };
    if (f.whole && !Number.isInteger(n)) return { problem: f.label + " must be a whole number." };
    if (n < f.min || n > f.max) return { problem: f.label + " " + t + " doesn't look right. Check it and try again." };
    result[f.key] = n;
  }
  const problem = resultProblem(kind, result);
  return problem ? { problem } : { result };
}
/** What's wrong with a result, however it got here, or null. */
export function resultProblem(kind: CheckKind, r: Record<string, number>): string | null {
  if (!Object.keys(r).length) return "Fill in at least one figure.";
  for (const f of CHECKS[kind].fields) {
    const n = r[f.key];
    if (n == null) { if (f.optional) continue; return "The " + f.label.toLowerCase() + " is missing."; }
    if (!isFinite(n) || n < f.min || n > f.max || (f.whole && !Number.isInteger(n))) return f.label + " " + n + " doesn't look right.";
  }
  return kind === "blood_pressure" && r.diastolic >= r.systolic ? "The top number should be bigger than the bottom one." : null;
}
/** 7.5 → "7 h 30 min" */
export function hoursText(h: number): string { const m = Math.round(h * 60); return (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " : "") : "") + (m % 60 || m < 60 ? (m % 60) + " min" : ""); }

export function resultText(c: Pick<CheckResult, "kind" | "result">): string {
  const r = c.result;
  if (c.kind === "blood_pressure") return r.systolic + "/" + r.diastolic + (r.pulse ? ", pulse " + r.pulse : "");
  if (c.kind === "sleep") return hoursText(r.hours);
  if (c.kind === "row" || c.kind === "swim_test") {
    const pace = c.kind === "row" && r.seconds ? ", " + timeText(r.seconds / r.metres * 500) + " per 500 m" : "";
    return r.metres.toLocaleString("en-GB") + " m" + (r.seconds ? " in " + timeText(r.seconds) : "") + pace;
  }
  return CHECKS.body_scan.fields.filter((f) => r[f.key] != null).map((f) => f.label.toLowerCase() + " " + r[f.key] + (f.unit === "%" ? "%" : " " + f.unit)).join(", ").replace(/^./, (x) => x.toUpperCase());
}

// ---------------- blood pressure ----------------
/* Limits for readings taken at home, from the NICE guideline the NHS uses (NG136): high from
   135/85, very high from 180/120. This is a signpost to a GP, not a diagnosis. */
export type PressureLevel = "ok" | "low" | "high" | "very_high";
export function pressureLevel(systolic: number, diastolic: number): PressureLevel {
  if (systolic >= 180 || diastolic >= 120) return "very_high";
  if (systolic >= 135 || diastolic >= 85) return "high";
  if (systolic < 90 || diastolic < 60) return "low";
  return "ok";
}
export const PRESSURE_ADVICE: Record<PressureLevel, string[]> = {
  ok: [],
  low: ["That's on the low side. If you feel dizzy or faint, see your GP."],
  high: ["That's high for a home reading. See your GP about it, and take your readings with you.", "One reading isn't a diagnosis. Keep measuring twice a day, sitting still for 5 minutes first."],
  very_high: ["That's very high. Sit quietly for 5 minutes and take it again.", "If it's still 180/120 or more, get medical help today: ring your GP, or 111 if they're closed.",
    "Call 999 now if you have chest pain, trouble breathing, confusion, weakness or numbness, trouble speaking, changes in your sight or a sudden severe headache."],
};
/** The same in a few words, for lists. */
export function pressureNote(c: Pick<CheckResult, "kind" | "result">): string {
  if (c.kind !== "blood_pressure") return "";
  return { ok: "", low: ". Low", high: ". High: see your GP", very_high: ". Very high: get medical help" }[pressureLevel(c.result.systolic, c.result.diastolic)];
}
/** Average of the last 7 days, once there are at least 4 readings to go on. */
export function pressureAverage(all: CheckResult[], today: string): { systolic: number; diastolic: number; n: number } | null {
  const xs = all.filter((c) => c.kind === "blood_pressure" && c.date > addDays(today, -7) && c.date <= today);
  if (xs.length < 4) return null;
  const mean = (k: string) => Math.round(xs.reduce((s, c) => s + c.result[k], 0) / xs.length);
  return { systolic: mean("systolic"), diastolic: mean("diastolic"), n: xs.length };
}

// ---------------- the plan's check-in list ----------------
/** What a line like "InBody at the gym" or "2 km row" is asking for. */
export function whatFor(item: string): CheckKind | "weigh_in" | "lifts" | null {
  if (/in-?body|body (scan|comp)|dexa/i.test(item)) return "body_scan";
  if (/blood pressure|\bbp\b/i.test(item)) return "blood_pressure";
  if (/\b(row|rowing|erg)\b/i.test(item)) return "row";
  if (/\bswim/i.test(item)) return "swim_test";
  if (/weigh/i.test(item)) return "weigh_in";
  if (/\blift|1rm|one-rep/i.test(item)) return "lifts";
  return null;
}
