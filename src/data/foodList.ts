/* foodList.ts — every food the app can find by itself, with or without signal: the foods
   you've saved, 200 everyday ones, and the UK government's table (loaded the first time
   it's needed, then kept on the phone with the rest of the app). */
import * as Store from "./store";
import { EVERYDAY } from "./everydayFoods";
import { foodKey, listed, myRef, pickOf, ukRef, type FoodPick, type Listed } from "../lib/food";

type UkRow = [code: string, name: string, kcal: number, protein: number | null, carbs: number | null, fat: number | null, ml?: 1];
let uk: Listed[] = [], byCode = new Map<string, FoodPick>(), loading: Promise<void> | null = null;

export function loadUkFoods(): Promise<void> {
  return (loading ||= import("./ukFoods.json?raw").then((m) => {
    const plain = new Map(EVERYDAY.map((e, i) => [e[0], { e, i }]));
    uk = (JSON.parse(m.default) as UkRow[]).map(([code, name, kcal, protein, carbs, fat, ml]) => {
      const x = plain.get(code), e = x?.e;
      const pick: FoodPick = { ref: ukRef + code, name: e ? e[1] : name, brand: "", per: 100, unit: ml ? "ml" : "g", kcal, protein, carbs, fat, serving: e ? { name: e[2], amount: e[3], about: true } : null };
      byCode.set(code, pick);
      return listed(pick, e ? name + " " + (e[4] || "") : "", x?.i);
    });
  }).catch((e) => { loading = null; throw e; }));
}
export const ukReady = () => uk.length > 0;

/** Everything to search: yours first, so they win a tie. */
export function allFoods(): Listed[] { return [...Store.rows("foods").map((f) => listed(pickOf(f))), ...uk]; }

/** The food behind an entry's reference, if the app still has it. */
export function findFood(ref: string): FoodPick | null {
  if (ref.startsWith(ukRef)) return byCode.get(ref.slice(ukRef.length)) || null;
  const f = ref.startsWith(myRef) && Store.row("foods", ref.slice(myRef.length));
  return f ? pickOf(f) : null;
}
/** How many times each food has been logged in the last 60 days. */
export function usesSince(date: string): (ref: string) => number {
  const n = new Map<string, number>();
  for (const e of Store.rows("food")) if (e.date >= date) n.set(foodKey(e), (n.get(foodKey(e)) || 0) + 1);
  return (ref) => n.get(ref) || 0;
}
