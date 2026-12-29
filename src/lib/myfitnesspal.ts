/* myfitnesspal.ts — reads the file MyFitnessPal gives you from "Export data": a zip of
   spreadsheets, or one of them on its own. Its food file has one line per meal, not per
   food, so that's what comes in: "Lunch from MyFitnessPal, 640 kcal". */
import { cellNumber, column, readCsv, readDates } from "./csv";
import { readZip } from "./zip";
import type { Meal } from "../data/tables";

export interface MfpMeal { date: string; meal: Meal; kcal: number; protein: number | null; carbs: number | null; fat: number | null }
export interface MfpFile { meals: MfpMeal[]; weights: { date: string; weight: number }[]; skipped: number }

const mealFor = (name: string): Meal => (/^break/i.test(name) ? "breakfast" : /^lunch/i.test(name) ? "lunch" : /^(dinner|tea|supper|evening)/i.test(name) ? "dinner" : /^drink/i.test(name) ? "drinks" : "snacks");

export function readSheet(text: string): MfpFile {
  const out: MfpFile = { meals: [], weights: [], skipped: 0 }, [head, ...rows] = readCsv(text);
  if (!head) return out;
  const date = column(head, /^date/i), meal = column(head, /^meal/i), kcal = column(head, /^(calories|energy)/i), weight = column(head, /^weight/i);
  if (date < 0) return out;
  const dates = readDates(rows.map((r) => r[date] || ""));
  if (kcal >= 0 && column(head, /^exercise/i) < 0) {
    const protein = column(head, /^protein/i), carbs = column(head, /^carb/i), fat = column(head, /^(total )?fat/i), kj = /kj|kilojoule/i.test(head[kcal]);
    const by = new Map<string, MfpMeal>();   // two custom meals can both count as snacks
    rows.forEach((r, i) => {
      const day = dates[i], n = cellNumber(r[kcal]);
      if (!day || n == null || n < 0 || n > 20000) { out.skipped++; return; }
      const grams = (c: number) => { const v = c < 0 ? null : cellNumber(r[c]); return v != null && v >= 0 && v <= 5000 ? v : null; };
      const m = meal < 0 ? "snacks" : mealFor(r[meal] || ""), x: MfpMeal = { date: day, meal: m, kcal: Math.round(kj ? n / 4.184 : n), protein: grams(protein), carbs: grams(carbs), fat: grams(fat) };
      if (!x.kcal && !x.protein && !x.carbs && !x.fat) return;
      const was = by.get(day + m), add = (a: number | null, b: number | null) => (a == null && b == null ? null : Math.round(((a || 0) + (b || 0)) * 10) / 10);
      by.set(day + m, was ? { ...x, kcal: was.kcal + x.kcal, protein: add(was.protein, x.protein), carbs: add(was.carbs, x.carbs), fat: add(was.fat, x.fat) } : x);
    });
    out.meals = Array.from(by.values());
  } else if (weight >= 0 && column(head, /^(exercise|reps?|sets?|set order|workout|distance)\b/i) < 0) {   // in a lifting log it's the bar's weight, not yours
    const by = new Map<string, number>();
    rows.forEach((r, i) => { const n = cellNumber(r[weight]); if (dates[i] && n && n > 20 && n < 1000) by.set(dates[i]!, n); });
    out.weights = Array.from(by, ([d, w]) => ({ date: d, weight: w }));
  }
  return out;
}

export async function readMfp(file: File): Promise<MfpFile> {
  const zip = /\.zip$/i.test(file.name) || file.type.includes("zip");
  const texts = zip ? await Promise.all((await readZip(file)).filter((e) => /\.csv$/i.test(e.name) && !/__MACOSX/.test(e.name)).map((e) => e.text())) : [await file.text()];
  const all = texts.map(readSheet), out = { meals: all.flatMap((x) => x.meals), weights: all.flatMap((x) => x.weights), skipped: all.reduce((n, x) => n + x.skipped, 0) };
  if (!out.meals.length && !out.weights.length) throw new Error("There's no food or weight in that file. In MyFitnessPal it's under Reports, then Export data, and it arrives by email as a zip.");
  return out;
}

const KG_PER_LB = 0.45359237;
export const toKg = (n: number, unit: "kg" | "lb") => Math.round((unit === "lb" ? n * KG_PER_LB : n) * 100) / 100;
/** kg or lb? Whichever puts the file closer to a weight we know. */
export function likelyUnit(weights: { weight: number }[], known: number | null): "kg" | "lb" {
  const mid = weights.map((w) => w.weight).sort((a, b) => a - b)[Math.floor(weights.length / 2)] || 0;
  return known ? (Math.abs(mid - known) <= Math.abs(mid * KG_PER_LB - known) ? "kg" : "lb") : mid > 130 ? "lb" : "kg";
}
/** The same meal always gets the same id, so importing twice changes nothing. */
export async function fixedId(...parts: string[]): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("|")))).slice(0, 16);
  h[6] = (h[6] & 15) | 0x80; h[8] = (h[8] & 63) | 0x80;   // marks it as a made-to-measure id (version 8)
  const x = Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
  return [x.slice(0, 8), x.slice(8, 12), x.slice(12, 16), x.slice(16, 20), x.slice(20)].join("-");
}
