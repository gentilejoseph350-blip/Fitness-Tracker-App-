/* food.ts — the sums behind the Food tab: portions, totals, targets and searching.
   No screen or database code in here, so all of it is easy to test. */
import type { Food, FoodEntry, Meal, MealItem, Nutrition } from "../data/tables";
import type { Phase } from "./plan";

/** Something you could log. The numbers are for `per` of `unit`. */
export interface FoodPick extends Nutrition {
  ref: string;                               // 'uk:12-313', 'mine:<id>', 'off:<barcode>', or '' if it's only in your diary
  name: string; brand: string; per: number; unit: string;
  serving: { name: string; amount: number; about: boolean } | null;   // about = a typical size, not a measured one
  barcode?: string; estimated?: boolean;
  last?: { amount: number; unit: string };   // what you had last time
}
type Macro = "protein" | "carbs" | "fat";
const MACROS: Macro[] = ["protein", "carbs", "fat"];
const tenth = (n: number) => Math.round(n * 10) / 10;

// ---------------- portions ----------------
const scale = (n: Nutrition, by: number): Nutrition => ({ kcal: Math.round(n.kcal * by), protein: n.protein == null ? null : tenth(n.protein * by), carbs: n.carbs == null ? null : tenth(n.carbs * by), fat: n.fat == null ? null : tenth(n.fat * by) });
/** What's in this much of it. `unit` is the food's own unit or its serving's name. */
export function portion(p: FoodPick, amount: number, unit: string): Nutrition {
  return scale(p, (unit !== p.unit && p.serving?.name === unit ? amount * p.serving.amount : amount) / p.per);
}
/** The same food in a different amount: everything goes up or down with it. */
export function resize<T extends MealItem>(e: T, amount: number): T { return e.amount ? { ...e, ...scale(e, amount / e.amount), amount } : e; }
/** Twice as much, or half: for a saved meal you had more or less of. */
export function timesOver<T extends MealItem>(e: T, by: number): T { return by === 1 ? e : e.amount ? resize(e, e.amount * by) : { ...e, ...scale(e, by) }; }

export const nice = (n: number) => String(Math.round(n * 100) / 100);
/** Servings like "half a tin" or "7 strawberries" can't be counted in the ordinary way. */
const uncountable = (unit: string) => /^(\d|half|quarter a)|,| an? |^medium$/.test(unit);
const plural = (w: string) => (/(fish|fries|s)$/.test(w) && !/ss$/.test(w) ? w : /(potato|tomato|mango)$/.test(w) || /(ss|x|ch|sh)$/.test(w) ? w + "es" : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ies" : w + "s");
/** "slice", "slices", "× half a tin" */
export const unitText = (amount: number, unit: string) => (uncountable(unit) ? (amount === 1 ? unit : "× " + unit) : amount <= 1 ? unit : plural(unit));
/** "80 g", "1 slice", "2½ slices", "half a tin" */
export function amountText(amount: number | null, unit: string): string {
  if (amount == null || !unit) return "";
  if (unit === "g" || unit === "ml") return unit === "ml" && amount >= 1000 ? litres(amount) : nice(amount) + " " + unit;
  const count = amount % 1 === 0.5 ? (amount > 1 ? Math.floor(amount) : "") + "½" : nice(amount);
  return amount === 1 && uncountable(unit) ? unit : count + " " + unitText(amount, unit);
}
export const litres = (ml: number) => (ml < 1000 ? Math.round(ml) + " ml" : nice(Math.round(ml / 50) / 20) + (Math.round(ml / 50) === 20 ? " litre" : " litres"));

export const ukRef = "uk:", myRef = "mine:", offRef = "off:";
/** One of your own foods, as something to log. */
export function pickOf(f: Food): FoodPick {
  return { ref: myRef + f.id, name: f.name, brand: f.brand, per: f.per, unit: f.unit, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, serving: f.servingAmount && f.unit !== "serving" ? { name: f.servingName || "serving", amount: f.servingAmount, about: false } : null, barcode: f.barcode || undefined };
}
/** Something from your diary, as something to log again. */
export function pickAgain(e: FoodEntry | MealItem, find: (ref: string) => FoodPick | null): FoodPick {
  const known = find(e.ref), last = e.amount ? { amount: e.amount, unit: e.unit } : undefined;
  if (known && last && (last.unit === known.unit || last.unit === known.serving?.name)) return { ...known, last };
  return { ref: "", name: e.name, brand: e.brand, per: e.amount || 1, unit: e.unit || "serving", kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, serving: null, estimated: e.estimated, last: last || { amount: 1, unit: "serving" } };
}

// ---------------- a day's total ----------------
export interface Totals { kcal: number; protein: number; carbs: number; fat: number; unknown: Macro[]; estimated: boolean }
/** Adds up what's known. `unknown` lists what some food doesn't say, so the real total is higher. */
export function totals(xs: Nutrition[]): Totals {
  const sum = (k: Macro) => tenth(xs.reduce((n, x) => n + (x[k] || 0), 0));
  return { kcal: Math.round(xs.reduce((n, x) => n + x.kcal, 0)), protein: sum("protein"), carbs: sum("carbs"), fat: sum("fat"), unknown: MACROS.filter((k) => xs.some((x) => x[k] == null)), estimated: xs.some((x) => (x as Partial<FoodEntry>).estimated) };
}

export interface FoodTargets { kcal: number; protein: number; carbs: number; fat: number }
const five = (n: number) => Math.round(n / 5) * 5;
/** Calories and protein come from the plan. Fat too if it says, otherwise 30% of calories.
    Carbs are whatever calories are left. */
export function foodTargets(p: Pick<Phase, "kcal" | "protein"> & { fat?: number }): FoodTargets {
  const fat = p.fat ?? five((p.kcal * 0.3) / 9);
  return { kcal: p.kcal, protein: p.protein, fat, carbs: Math.max(0, five((p.kcal - p.protein * 4 - fat * 9) / 4)) };
}

export function mealAt(hour: number): Meal { return hour < 11 ? "breakfast" : hour < 15 ? "lunch" : hour < 17 ? "snacks" : hour < 21 ? "dinner" : "snacks"; }

/** Do the numbers make sense together? Returns what looks wrong, or null. */
export function oddNumbers(n: Nutrition, per: number, unit: string): string | null {
  const known = (n.protein || 0) + (n.carbs || 0) + (n.fat || 0), from = (n.protein || 0) * 4 + (n.carbs || 0) * 4 + (n.fat || 0) * 9;
  if (unit === "g" && n.kcal > per * 9.1) return "That's more calories than pure fat. Is it kJ instead of kcal?";
  if (unit === "g" && known > per * 1.05) return "Protein, carbs and fat add up to more than " + nice(per) + " g.";
  if (from > n.kcal * 1.3 + 25) return "Protein, carbs and fat add up to about " + Math.round(from) + " kcal, which is more than it says.";
  if (n.protein != null && n.carbs != null && n.fat != null && n.kcal > from * 1.5 + 60) return "Protein, carbs and fat only add up to about " + Math.round(from) + " kcal. That's normal for alcohol. Otherwise check the label.";
  return null;
}

// ---------------- searching ----------------
/** main = the words before any comma or "with": "Porridge" in "Porridge, made with milk".
    kind = the first word of its official name: "cheese" for Cheddar. rank = its place in the
    everyday list, most common first. */
export interface Listed { pick: FoodPick; main: string[]; also: string[]; kind: string; size: number; rank?: number }
const SAME: Record<string, string> = {
  yoghurt: "yogurt", hummus: "houmous", coke: "cola", pepsi: "cola", spud: "potato", tattie: "potato", tatty: "potato", brocolli: "broccoli", brocoli: "broccoli", omlette: "omelette", omelet: "omelette",
  nutella: "nut spread", oj: "orange juice", chili: "chilli", tinned: "canned", oatmeal: "porridge",
};
const SKIP = new Set(["with", "and", "of", "a", "the", "in", "some", "my", "from", "an", "i", "had", "for", "on"]);
const MEASURES = new Set(["g", "ml", "x", "pint", "slice", "glass", "mug", "cup", "bowl", "tin", "can", "bottle", "piece", "portion", "handful", "gram", "bag", "plate", "large", "small", "medium"]);
export function wordsOf(text: string): string[] { return text.toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9%é]+/).filter(Boolean); }
const single = (w: string) => (w.length < 4 || /(ss|us|is)$/.test(w) ? w : w.replace(/ies$/, "y").replace(/(tomato|potato|mango)es$/, "$1").replace(/s$/, ""));
export function listed(pick: FoodPick, also = "", rank?: number): Listed {
  const [main] = pick.name.split(/,| with /), words = wordsOf(pick.name + " " + pick.brand + " " + also).map(single);
  return { pick, main: wordsOf(main).map(single), also: words, kind: single(wordsOf(also)[0] || ""), size: main.split(" ").length + pick.name.split(" ").length * 0.3, rank };
}

/** "2 boiled eggs" → the words to look for, and how much. */
export function readTyped(typed: string): { want: string[]; amount: number | null; unit: string } {
  const m = /^\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(g|ml|x)?\b\s*(?=.*[a-z])/i.exec(typed), rest = m ? typed.slice(m[0].length) : typed;
  const named = wordsOf(rest).map(single).filter((w) => !SKIP.has(w) && !MEASURES.has(w) && !/^\d+%?$/.test(w));
  return { want: named.flatMap((w) => (SAME[w] || w).split(" ")), amount: m ? Number(m[1].replace(",", ".")) : null, unit: (m?.[2] || "").toLowerCase().replace("x", "") };
}

/** Foods with every word you typed in their name, best first: yours, then everyday ones, then
    the rest. `uses` is how often you've had it lately. */
export function searchFoods(typed: string, foods: Listed[], uses: (ref: string) => number = () => 0, limit = 40): FoodPick[] {
  const { want, amount, unit } = readTyped(typed);
  if (!want.length) return [];
  const found: { pick: FoodPick; score: number }[] = [];
  for (const f of foods) {
    let score = 0;
    for (const w of want) {
      const at = f.main.indexOf(w);
      if (at >= 0 || w === f.kind) score += 14 + (f.rank != null || at === 0 ? 5 : 0);
      else if (f.main.some((x) => x.startsWith(w))) score += 7;
      else if (f.also.some((x) => x.startsWith(w))) score += 5;
      else { score = -1; break; }
    }
    if (score < 0) continue;
    found.push({ pick: f.pick, score: score / want.length - f.size + (f.rank != null ? 20 - f.rank / 20 : 0) + (f.pick.ref.startsWith(myRef) ? 30 : 0) + Math.min(5, uses(f.pick.ref)) * 6 });
  }
  const best = found.sort((a, b) => b.score - a.score || a.pick.name.length - b.pick.name.length).slice(0, limit).map((x) => x.pick);
  if (amount == null) return best;
  return best.map((p) => (unit ? (unit === p.unit ? { ...p, last: { amount, unit } } : p) : p.serving && amount <= 20 ? { ...p, last: { amount, unit: p.serving.name } } : p));
}

/** What you've had lately, newest and most frequent first, what you have at this meal ahead
    of the rest. Each comes with the amount you had last time. */
export function recentFoods(entries: FoodEntry[], meal: Meal, find: (ref: string) => FoodPick | null, limit = 25): FoodPick[] {
  const by = new Map<string, { e: FoodEntry; score: number }>();
  const sorted = [...entries].filter((e) => e.name !== WATER && e.source !== "mfp").sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1));
  sorted.slice(0, 400).forEach((e, i) => {
    const k = foodKey(e), x = by.get(k), worth = (e.meal === meal ? 3 : 1) / (1 + i / 40);
    if (x) x.score += worth; else by.set(k, { e, score: worth });
  });
  return Array.from(by.values()).sort((a, b) => b.score - a.score).slice(0, limit).map((x) => pickAgain(x.e, find));
}
export const foodKey = (e: { ref: string; name: string; brand: string }) => e.ref || (e.name + "|" + e.brand).toLowerCase();
export const WATER = "Water";

// ---------------- barcodes ----------------
/** 8, 12 or 13 digits (14 on boxes) whose last one checks out. */
export function realBarcode(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const d = code.split("").map(Number), check = d.pop()!;
  const sum = d.reverse().reduce((n, x, i) => n + x * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check;
}
export const sameBarcode = (a: string, b: string) => a.replace(/^0+/, "") === b.replace(/^0+/, "");
