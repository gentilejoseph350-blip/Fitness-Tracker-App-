/* mealIdeas.ts — gathers what you could eat next: your saved meals, what you've had in the last
   60 days, and simple meals made of everyday foods. The choosing is in lib/mealIdeas.ts. */
import * as Store from "./store";
import { findFood, foodOn, logItems, targetsOn } from "./foodList";
import { SIMPLE_MEALS } from "./simpleMeals";
import type { FoodEntry, Meal, MealItem } from "./tables";
import { portion, totals, ukRef } from "../lib/food";
import { eatenBefore, leaveOut, mealKey, nextMeal, pickIdeas, roomFor, roomText, WHEN, type Candidate, type Idea, type Room, type When } from "../lib/mealIdeas";
import { addDays } from "../lib/dates";

/** The words that say what a food is, without how it was cooked or how fatty it is. */
const PLAIN = /\b(raw|cooked|grilled|boiled|poached|baked|roast|fried|tinned|dry|dried|plain|lean|with|and|made|the|fat|free|low|reduced|half|semi|skimmed|whole|white|brown|wholemeal|style|drained|toasted|oven|water|skin|salted|takeaway|large|small)\b/g;
const wordsIn = (name: string) => (name.toLowerCase().replace(PLAIN, " ").match(/[a-z]{3,}/g) || []).map((w) => w.replace(/(?<=..)(es|s)$/, ""));

/** Everything there is to choose from, before looking at what fits. */
function candidates(today: string): Candidate[] {
  const since = addDays(today, -60), recent = Store.rows("food").filter((e) => e.date >= since && e.date <= today), yours = eatenBefore(recent, since), had = new Map(yours.map((c) => [c.id, c]));
  const saved = Store.rows("meals").filter((m) => m.items.length).map((m): Candidate => {
    const was = had.get("yours:" + mealKey(m.items));
    if (was) had.delete(was.id);
    return { id: "saved:" + m.id, name: m.name, items: m.items, from: "saved", when: was?.when || WHEN.filter((w) => w !== "snacks" || totals(m.items).kcal <= 350), times: was?.times || 0, last: was?.last || null, known: 1 };
  });
  const refs = new Set(recent.map((e) => e.ref)), words = new Set(recent.flatMap((e) => wordsIn(e.name))), no = leaveOut(Store.coachNotes().split(/[.;\n]+/), recent.map((e) => e.name));
  const fresh = SIMPLE_MEALS.flatMap(([id, name, when, foods]): Candidate[] => {
    const items = foods.flatMap(([code, amount]): MealItem[] => { const p = findFood(ukRef + code); return p ? [{ name: p.name, brand: "", amount, unit: p.unit, ...portion(p, amount, p.unit), estimated: false, ref: p.ref }] : []; });
    if (items.length < foods.length || items.some((i) => no(i.name)) || no(name)) return [];   // the food list is still loading, or it isn't for you
    return [{ id: "new:" + id, name, items, from: "new", when, times: 0, last: null, known: items.filter((i) => refs.has(i.ref) || wordsIn(i.name).some((w) => words.has(w))).length / items.length }];
  });
  return [...saved, ...had.values(), ...fresh];
}

export interface Ideas { when: When; left: { kcal: number; protein: number }; /** Something's logged today. */ any: boolean; room: Room; ideas: Idea[]; say: string; /** How many you've said aren't for you. */ hidden: number }
let memo: { key: string; all: Candidate[] } | null = null;
/** What fits what's left today, for the next meal unless you say which. Null with no target to go by. */
export function ideasFor(today: string, hour: number, asked?: When): Ideas | null {
  const target = targetsOn(today), eaten = foodOn(today), t = totals(eaten);
  if (!target) return null;
  const key = [Store.getTick(), today, !!findFood(ukRef + SIMPLE_MEALS[0][3][0][0])].join();
  if (memo?.key !== key) memo = { key, all: candidates(today) };
  const no = Store.prefs().notMe, food = eaten.filter((e) => e.meal !== "drinks" && e.kcal > 0), had = new Set<Meal>(food.map((e) => e.meal)), when = asked || nextMeal(hour, had);
  const left = { kcal: target.kcal - t.kcal, protein: Math.max(0, target.protein - t.protein) }, room = roomFor(when, left, hour, had);
  const today1 = new Set(["breakfast", "lunch", "dinner", "snacks"].map((m) => "yours:" + mealKey(food.filter((e) => e.meal === m))));   // you won't want the same again today
  const all = memo.all.filter((c) => !no.includes(c.id) && !today1.has("yours:" + mealKey(c.items)));
  return { when, left, any: food.length > 0, room, ideas: pickIdeas(all, room, when, today), say: roomText(left, food.length > 0, hour), hidden: no.length };
}

/** Put one in the diary. Gives back what was added, so it can be undone. */
export function addIdea(i: Idea, when: When, date: string): { entries: FoodEntry[]; undo: () => void } {
  const entries = logItems(i.items, when, date);
  return { entries, undo: () => entries.forEach((e) => Store.dropRow("food", e)) };
}
const own = (id: string) => id.replace(/:big$/, "");
/** Never suggest this one again, or bring back everything you'd hidden. */
export function notForMe(id: string) { Store.setPrefs({ notMe: Array.from(new Set([...Store.prefs().notMe, own(id)])) }); }
export function forgetNotForMe() { Store.setPrefs({ notMe: [] }); }
