/* bodyscan.ts — turns an InBody file, or what was read off a photo of the sheet, into figures
   for the check-in form. Nothing here saves: you always see the numbers first. */
import { CHECKS, resultProblem } from "./checkins";
import { cellNumber, readCsv, readDates } from "./csv";

const FIELDS = CHECKS.body_scan.fields;
/* InBody doesn't publish its file layout, and it differs between the phone app and the gym's
   software, so columns are found by name: "Skeletal Muscle Mass(kg)", "38. SMM (Skeletal
   Muscle Mass)" and "SMM" all count. */
const NAMES: Record<string, RegExp> = {
  weight_kg: /^(body )?weight$/, muscle_kg: /^(skeletal muscle( mass)?|smm)$/, fat_kg: /^((body )?fat mass|bfm|body fat)$/, body_fat_pct: /^(percent(age)? (of )?body fat|body fat (percent(age)?|%)|body fat|pbf)$/,
  bmi: /^(bmi|body mass index)$/, water_l: /^(total body water|tbw)$/, protein_kg: /^proteins?$/, mineral_kg: /^minerals?$/, bmr_kcal: /^(basal metabolic rate|bmr)$/,
  visceral_level: /^(visceral fat level|vfl)$/, waist_hip: /^(waist[- ]?(to[- ])?hip ratio|whr)$/, score: /^(inbody|fitness) score$/,
  ...Object.fromEntries(["left arm", "right arm", "trunk", "left leg", "right leg"].map((p) => ["lean_" + p.replace(" ", "_"), new RegExp("^(" + p + " lean( mass)?|(lean mass|ffm) of (the )?" + p + ")$")])),
};
const KG_PER_LB = 0.45359237, KJ_PER_KCAL = 4.184;

interface Col { key: string; at: number; by: number }
function columns(head: string[]): Col[] {
  const out: Col[] = [];
  head.forEach((h, at) => {
    const clean = h.toLowerCase().replace(/^\d+\.\s*/, "").trim(), inside = /\(([^)]*)\)/.exec(clean)?.[1]?.trim() || "", names = [clean.replace(/\s*\([^)]*\)/g, "").replace(/\.$/, "").trim(), inside];
    const pounds = /\blbs?\b/.test(clean), kilos = /\bkg\b/.test(clean), percent = /%/.test(clean);
    for (const [key, re] of Object.entries(NAMES)) {
      if (out.some((c) => c.key === key) || !names.some((n) => re.test(n))) continue;
      if (names.includes("body fat") && (key === "fat_kg" ? !(pounds || kilos) : key === "body_fat_pct" && !percent)) continue;   // "Body fat" alone could be either
      out.push({ key, at, by: pounds && key !== "bmr_kcal" ? KG_PER_LB : key === "bmr_kcal" && /\bkj\b/.test(clean) ? 1 / KJ_PER_KCAL : 1 });
      break;
    }
  });
  return out;
}
const tidy = (n: number) => Math.round(n * 100) / 100;

export interface ScanRow { date: string; result: Record<string, number> }
/** Every scan in an InBody CSV, newest first. `skipped` = rows that didn't make sense;
    `converted` = it was in pounds. */
export function readScanCsv(text: string): { scans: ScanRow[]; skipped: number; converted: boolean } {
  const rows = readCsv(text), top = rows.findIndex((r) => columns(r).length >= 2);
  if (top < 0) throw new Error("That file doesn't have body scan figures in it. Try a photo of the sheet instead.");
  const head = rows[top], cols = columns(head), when = head.findIndex((h) => /\bdate\b|\btime\b/i.test(h) && !/birth/i.test(h));
  if (when < 0) throw new Error("That file doesn't say when each scan was. Try a photo of the sheet instead.");
  const body = rows.slice(top + 1), days = readDates(body.map((r) => r[when] || "")), scans = new Map<string, ScanRow>();
  let skipped = 0;
  body.forEach((r, i) => {
    const result: Record<string, number> = {};
    for (const c of cols) {
      const n = cellNumber(r[c.at]), v = n == null ? 0 : tidy(n * c.by), f = FIELDS.find((x) => x.key === c.key)!;
      if (v > 0 && !(f.more && (v < f.min || v > f.max))) result[c.key] = v;   // an odd extra isn't worth losing the scan for
    }
    const date = days[i];
    if (!date || resultProblem("body_scan", result)) { skipped++; return; }
    if (!scans.has(date)) scans.set(date, { date, result });   // two in one day: the first in the file
  });
  if (!scans.size) throw new Error("No scans could be read from that file. Try a photo of the sheet instead.");
  return { scans: Array.from(scans.values()).sort((a, b) => (a.date < b.date ? 1 : -1)), skipped, converted: cols.some((c) => c.by === KG_PER_LB) };
}

/** What Claude read off the sheet, as text for the form. Anything it couldn't read stays empty.
    The arms, legs and middle come as a list. */
export function typedFrom(read: Record<string, unknown>): Record<string, string> {
  const limbs = Array.isArray(read.lean) ? Object.fromEntries(read.lean.map((x) => ["lean_" + x?.part, x?.kg])) : {};
  return Object.fromEntries(FIELDS.flatMap((f) => { const n = f.limb && limbs[f.key] != null ? limbs[f.key] : read[f.key]; return typeof n === "number" && isFinite(n) && n > 0 ? [[f.key, String(tidy(n))]] : []; }));
}
/** The lean weight of each arm and leg and the middle, or null if the scan doesn't say. */
export function limbsOf(r: Record<string, number>): { left_arm?: number; right_arm?: number; trunk?: number; left_leg?: number; right_leg?: number } | null {
  const has = FIELDS.filter((f) => f.limb && r[f.key] != null);
  return has.length ? Object.fromEntries(has.map((f) => [f.key.slice(5), r[f.key]])) : null;
}

/** Do the figures agree with each other? A misread digit usually shows up here. */
export function scanDoubt(r: Record<string, number>): string | null {
  if (r.weight_kg && r.fat_kg && r.body_fat_pct) {
    const pct = r.fat_kg / r.weight_kg * 100;
    if (Math.abs(pct - r.body_fat_pct) > 1) return tidy(r.fat_kg) + " kg of fat at " + tidy(r.weight_kg) + " kg would be " + pct.toFixed(1) + "%, not " + r.body_fat_pct + "%. Check those three against the sheet.";
  }
  if (r.weight_kg && r.muscle_kg && r.fat_kg && r.muscle_kg + r.fat_kg >= r.weight_kg) return "Muscle and fat add up to more than the weight. Check them against the sheet.";
  return null;
}
