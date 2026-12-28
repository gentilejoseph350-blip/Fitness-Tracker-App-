/* foodList.ts — every food the app can find by itself, with or without signal: the foods
   you've saved, 200 everyday ones, and the UK government's table (loaded the first time
   it's needed, then kept on the phone with the rest of the app). */
import { useEffect, useState } from "react";
import * as Store from "./store";
import { EVERYDAY } from "./everydayFoods";
import type { Food, FoodEntry, Meal, MealItem } from "./tables";
import { foodKey, foodTargets, listed, myRef, offRef, pickOf, portion, timesOver, ukRef, WATER, type FoodPick, type FoodTargets, type Listed } from "../lib/food";
import { addDays } from "../lib/dates";
import { phaseOn } from "../lib/plan";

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
/** Loads the table for a screen that needs it, and redraws that screen once it's there. */
export function useFoodList(): "loading" | "ready" | "failed" {
  const [state, set] = useState<"loading" | "ready" | "failed">(uk.length ? "ready" : "loading");
  useEffect(() => { let here = true; loadUkFoods().then(() => here && set("ready"), () => here && set("failed")); return () => { here = false; }; }, []);
  return state;
}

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
/** The amount you had of each food the last time. */
export function lastAmounts(): (ref: string) => FoodPick["last"] {
  const last = new Map<string, FoodEntry>();
  for (const e of Store.rows("food")) { const k = foodKey(e), was = last.get(k); if (e.amount && (!was || (e.date + e.createdAt) > (was.date + was.createdAt))) last.set(k, e); }
  return (ref) => { const e = last.get(ref); return e ? { amount: e.amount!, unit: e.unit } : undefined; };
}

// ---------------- logging ----------------
/** Put something in the diary. Shop-bought food is also kept in your own foods, so next time
    it's there without signal. */
export function logFood(pick: FoodPick, amount: number, unit: string, meal: Meal, date: string): FoodEntry {
  let ref = pick.ref;
  if (ref.startsWith(offRef)) {
    const have = Store.rows("foods").find((f) => f.ref === ref || (f.barcode && f.barcode === pick.barcode));
    const f: Food = have || { ...Store.fresh(), name: pick.name, brand: pick.brand, barcode: pick.barcode || null, ref, per: pick.per, unit: pick.unit === "ml" ? "ml" : "g", kcal: pick.kcal, protein: pick.protein, carbs: pick.carbs, fat: pick.fat, servingName: pick.serving?.name || "", servingAmount: pick.serving?.amount || null };
    if (!have) Store.putRow("foods", f);
    ref = myRef + f.id;
  }
  const e: FoodEntry = { ...Store.fresh(), date, meal, name: pick.name, brand: pick.brand, amount, unit: unit.slice(0, 40), ...portion(pick, amount, unit), estimated: !!pick.estimated, source: "app", ref, note: "" };
  Store.putRow("food", e);
  return e;
}
export function logItems(items: MealItem[], meal: Meal, date: string, source = "app", by = 1): FoodEntry[] {
  return items.map((i) => {
    const { name, brand, amount, unit, kcal, protein, carbs, fat, estimated, ref } = timesOver(i, by);
    const e: FoodEntry = { ...Store.fresh(), date, meal, name, brand, amount, unit, kcal, protein, carbs, fat, estimated, source, ref, note: "" };
    Store.putRow("food", e);
    return e;
  });
}

// ---------------- a day's food ----------------
export function foodOn(date: string): FoodEntry[] {
  return Store.rows("food").filter((e) => e.date === date).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}
/** The plan's targets for that day, or null with no plan. */
export function targetsOn(date: string): FoodTargets | null {
  const plan = Store.planOn(date), phase = plan && phaseOn(plan, date);
  return phase ? foodTargets(phase) : null;
}
/** What you had at this meal the last time, if that was in the past week. */
export function lastMeal(meal: Meal, date: string): { date: string; entries: FoodEntry[] } | null {
  const near = Store.rows("food").filter((e) => e.meal === meal && e.date < date && e.date >= addDays(date, -7) && e.name !== WATER);
  const day = near.reduce((d, e) => (e.date > d ? e.date : d), "");
  return day ? { date: day, entries: near.filter((e) => e.date === day).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)) } : null;
}
/** How much of a drink there was, if the app can tell. */
export function drinkMl(e: FoodEntry): number {
  if (e.unit === "ml") return e.amount || 0;
  const f = findFood(e.ref);
  return f?.unit === "ml" && f.serving?.name === e.unit ? (e.amount || 0) * f.serving.amount : 0;
}
/** Water goes up in one entry a day, rather than a list of glasses. */
export function addWater(date: string, ml: number) {
  const have = foodOn(date).find((e) => e.name === WATER && e.unit === "ml");
  Store.putRow("food", have ? { ...have, amount: (have.amount || 0) + ml } : { ...Store.fresh(), date, meal: "drinks", name: WATER, brand: "", amount: ml, unit: "ml", kcal: 0, protein: 0, carbs: 0, fat: 0, estimated: false, source: "app", ref: "", note: "" }, 700);
}
