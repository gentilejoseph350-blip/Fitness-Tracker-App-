/* mealIdeas.ts — what you could eat next: meals that fit the calories and protein you've got left
   today. Meals you've saved or had before come first, then simple ones made of everyday foods.
   Plain sums, no AI, so it costs nothing and works with no signal. data/mealIdeas.ts gathers what
   there is to choose from. Pure functions. */
import type { FoodEntry, Meal, MealItem } from "../data/tables";
import { foodKey, resize, totals, WATER } from "./food";

export type When = "breakfast" | "lunch" | "dinner" | "snacks";
export const WHEN: When[] = ["breakfast", "lunch", "dinner", "snacks"];
/** How a day's food tends to split, the most calories to aim for at once, and the most protein. */
const SHARE: Record<When, number> = { breakfast: 0.25, lunch: 0.3, dinner: 0.35, snacks: 0.1 };
const MOST: Record<When, number> = { breakfast: 800, lunch: 1000, dinner: 1100, snacks: 400 };
/** Under this, there's no meal to suggest. */
export const NO_ROOM = 80;

// ---------------- how much there is to fill ----------------
/** Where the day has got to: 0 = breakfast still to come, 3 = only snacks are left. */
const stage = (hour: number) => (hour < 11 ? 0 : hour < 15 ? 1 : hour < 21 ? 2 : 3);
/** The next proper meal you haven't logged, or a snack once dinner's done. */
export function nextMeal(hour: number, had: Set<Meal>): When {
  return WHEN.slice(stage(hour), 3).find((m) => !had.has(m)) || "snacks";
}
export interface Room { /** Left today. */ kcal: number; protein: number; /** What this one meal should come to. */ want: { kcal: number; protein: number } }
/** What's left today, and the share of it for one meal, so lunch doesn't use up dinner's. */
export function roomFor(when: When, left: { kcal: number; protein: number }, hour: number, had: Set<Meal>): Room {
  const from = stage(hour), toCome = WHEN.filter((m, i) => m === when || (i >= from && !had.has(m))), share = SHARE[when] / toCome.reduce((n, m) => n + SHARE[m], 0);
  const kcal = Math.max(0, left.kcal), protein = Math.max(0, left.protein);
  return { kcal, protein, want: { kcal: Math.min(MOST[when], kcal * share), protein: Math.min(when === "snacks" ? 35 : 60, protein * share) } };
}

// ---------------- what there is to choose from ----------------
export interface Candidate {
  id: string; name: string; items: MealItem[];
  /** saved = a meal you saved, yours = something you've logged, new = put together from everyday foods. */
  from: "saved" | "yours" | "new"; when: When[];
  /** How often you've had it, and when you last did. For a new one, how many of its foods you log. */
  times: number; last: string | null; known: number;
}
export interface Idea extends Candidate { kcal: number; protein: number }

const itemOf = (e: FoodEntry): MealItem => ({ name: e.name, brand: e.brand, amount: e.amount, unit: e.unit, kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, estimated: e.estimated, ref: e.ref });
export const mealKey = (items: { ref: string; name: string; brand: string }[]) => Array.from(new Set(items.map(foodKey))).sort().join("+");
/** "Chicken breast, basmati rice and broccoli": the biggest first, without how each was cooked. */
export function mealTitle(items: MealItem[]): string {
  if (items.length === 1) return items[0].name;
  const names = Array.from(new Set([...items].sort((a, b) => b.kcal - a.kcal).map((i) => i.name.split(",")[0].trim()))), shown = names.length > 4 ? names.slice(0, 3) : names, more = names.length - shown.length;
  const low = shown.map((n, i) => (i && /^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n));
  return more ? low.join(", ") + " and " + more + " more" : low.length > 1 ? low.slice(0, -1).join(", ") + " and " + low[low.length - 1] : low[0] || "";
}
/** Whole meals from your diary, and single foods as snacks. The same foods again count as the same
    meal, with the amounts you had last time. */
export function eatenBefore(entries: FoodEntry[], since: string): Candidate[] {
  const sat = new Map<string, FoodEntry[]>(), out = new Map<string, Candidate>();
  for (const e of entries) if (e.date >= since && e.meal !== "drinks" && e.name !== WATER && e.kcal > 0) { const k = e.date + "|" + e.meal; sat.set(k, [...(sat.get(k) || []), e]); }
  const add = (es: FoodEntry[], when: When) => {
    const key = mealKey(es), was = out.get(key), last = es[0].date;
    if (es.some((e) => !e.name || e.name === "Quick add")) return;   // nothing to say it was
    const newer = !was || last > was.last!;
    out.set(key, { id: "yours:" + key, name: newer ? mealTitle(es) : was.name, items: newer ? es.map(itemOf) : was.items, from: "yours", when: Array.from(new Set([...(was?.when || []), when])), times: (was?.times || 0) + 1, last: newer ? last : was.last, known: 1 });
  };
  for (const [k, es] of sat) {
    const when = k.split("|")[1] as When;
    if (es.length <= 8) add(es, when);
    if (when !== "snacks" && es.length > 1) for (const e of es) if (e.kcal <= 300 && (e.protein || 0) >= 10) add([e], "snacks");
  }
  return Array.from(out.values());
}

// ---------------- foods to leave out ----------------
const MEAT = "chicken|beef|steak|mince|pork|bacon|ham|sausages?|turkey|lamb|salami|chorizo|burger|kebab|bolognese|lasagne|chilli con carne|shepherd|tikka|korma|curry|gammon|duck|pepperoni", FISH = "tuna|salmon|cod|haddock|mackerel|prawns?|fish|sardines?|trout", DAIRY = "milk|yogurt|cheddar|cheese|feta|halloumi|mozzarella|parmesan|butter|cream|custard|latte|lasagne|korma", EGG = "eggs?|omelette|mayonnaise";
const GROUPS: [said: RegExp, foods: string][] = [
  [/\bvegan\b/, [MEAT, FISH, DAIRY, EGG, "honey"].join("|")], [/\bvegetarian|\bveggie\b|\bmeat\b/, MEAT + "|" + FISH], [/\bfish\b|\bseafood\b/, FISH], [/\bshellfish\b|\bprawn/, "prawns?"],
  [/\bdairy\b|\blactose\b|\bmilk\b/, DAIRY], [/\begg/, EGG], [/\bnuts?\b|\bpeanut/, "nuts?|peanuts?|almonds?|cashews?|walnuts?|granola|muesli|pesto"], [/\bpork\b|\bhalal\b/, "pork|bacon|ham|sausages?|salami|chorizo"], [/\bbeef\b/, "beef|steak|mince|burger|bolognese|lasagne|chilli con carne"],
  [/\bgluten\b|\bcoeliac\b|\bwheat\b/, "bread|toast|roll|wrap|bagel|muffin|pasta|spaghetti|noodles|couscous|lasagne|weetabix|cereal|oats?|porridge|oatcakes?|granola|muesli|burger|sausages?|fish finger|gravy|pie|crumpet|houmous"],
];
const word = (foods: string) => new RegExp("\\b(" + foods + ")\\b", "i");
const isMeat = word(MEAT + "|" + FISH), meatFree = /\b(quorn|vegan|vegetarian|veggie|meat[- ]free|plant|tofu|bean burger)\b/i;
/** Foods a new idea mustn't have in it. It reads what the coach has been asked to remember, such as
    an allergy or "doesn't eat fish", and leaves out meat if nothing you log has any. */
export function leaveOut(notes: string[], logged: string[]): (name: string) => boolean {
  const out: RegExp[] = [];
  for (const n of notes) {
    const t = n.toLowerCase();
    if (!/\b(allerg\w*|intoleran\w*|coeliac|vegan|vegetarian|veggie|halal|no|not|never|avoid\w*|hates?|dislikes?|without|free|can'?t|cannot|don'?t|doesn'?t|won'?t)\b/.test(t)) continue;
    for (const [said, foods] of GROUPS) if (said.test(t)) out.push(word(foods));
  }
  if (logged.length >= 20 && !logged.some((n) => isMeat.test(n) && !meatFree.test(n))) out.push(isMeat);
  return (name) => !meatFree.test(name) && out.some((r) => r.test(name));
}

// ---------------- choosing ----------------
/** A steady nudge that changes each day, so the same few ideas don't always win. */
const nudge = (id: string, day: string) => { let h = 7; for (const c of id + day) h = (h * 31 + c.charCodeAt(0)) >>> 0; return (h % 100) / 1000; };
const measured = (c: Candidate): Idea => { const t = totals(c.items); return { ...c, kcal: t.kcal, protein: Math.round(t.protein) }; };
/** A bigger plate of the same thing, in amounts you'd weigh out. */
function bigger(c: Idea): Idea {
  const items = c.items.map((i) => (i.amount ? resize(i, Math.round((i.amount * 1.5) / 5) * 5) : i));
  return measured({ ...c, id: c.id + ":big", name: c.name + ", large", items });
}
/** How well it fits, and how much it's your sort of food. Nothing goes over what's left today. */
function score(i: Idea, room: Room, when: When, day: string): number {
  const { want } = room, close = 1 - Math.min(1, Math.abs(i.kcal - want.kcal) / Math.max(want.kcal, 1)), protein = want.protein < 5 ? 1 : Math.min(1, i.protein / want.protein);
  const yours = i.from === "saved" ? 0.8 : i.from === "yours" ? Math.min(0.9, 0.45 + i.times * 0.1) : 0.4 * i.known;
  return protein * 1.2 + close + yours + nudge(i.id, day) - (i.when.includes(when) ? 0 : 0.2);
}
const MAINS: When[] = ["lunch", "dinner"];
/** The best few for this meal, best first and not all the same thing. */
export function pickIdeas(all: Candidate[], room: Room, when: When, day: string, limit = 8): Idea[] {
  if (room.kcal < NO_ROOM) return [];
  const suits = (c: Candidate) => c.when.includes(when) || (MAINS.includes(when) && c.when.some((w) => MAINS.includes(w)));
  // Room for a bit more than this meal's share, but never past what's left.
  const most = Math.min(room.kcal, room.want.kcal * 1.35), least = when === "snacks" ? 40 : Math.min(250, room.want.kcal * 0.45);
  const sized = all.map(measured).flatMap((i) => (i.from === "new" && when !== "snacks" && !i.when.includes("snacks") ? [i, bigger(i)] : [i])), fits = (i: Idea, from: number) => i.kcal <= most && i.kcal >= from;
  const ranked = (xs: Idea[]) => xs.map((i) => ({ i, s: score(i, room, when, day) })).sort((a, b) => b.s - a.s).map((x) => x.i);
  const out: Idea[] = [], add = (xs: Idea[]) => {
    for (const i of xs) {
      if (out.length >= limit) return;
      const mine = new Set(i.items.map(foodKey)), main = (x: Idea) => foodKey([...x.items].sort((a, b) => (b.protein || 0) - (a.protein || 0))[0]);
      const alike = (o: Idea) => { const theirs = o.items.map(foodKey), both = theirs.filter((k) => mine.has(k)).length; return both / (mine.size + new Set(theirs).size - both) >= 0.5; };
      if (out.some(alike) || out.filter((o) => main(o) === main(i)).length >= 2) continue;
      out.push(i);
    }
  };
  add(ranked(sized.filter((i) => suits(i) && fits(i, least))));
  // Not much room for a meal: something small still helps.
  if (when !== "snacks" && out.length < 3) add(ranked(sized.filter((i) => i.when.includes("snacks") && fits(i, 40))));
  return out;
}

// ---------------- in words ----------------
/** What to say about the room that's left. `any` = something's logged today. */
/** What's left today, in a few words. */
export function roomShort(left: { kcal: number; protein: number }): string {
  if (left.kcal < NO_ROOM) return left.kcal < -150 ? "Past today's target, and that's OK" : "Today's calories are done";
  return Math.round(left.kcal).toLocaleString("en-GB") + " kcal" + (left.protein >= 5 ? ", " + Math.round(left.protein) + " g protein" : "") + " left";
}
export function roomText(left: { kcal: number; protein: number }, any: boolean, hour: number): string {
  if (left.kcal < -150) return "You're past today's target, and that's OK. One day doesn't undo anything, so eat as normal tomorrow.";
  if (left.kcal < NO_ROOM) return "That's today's calories done." + (left.protein > 20 ? " A bit short on protein is fine for one day." : "") + " If you're still hungry, have some fruit, veg or a yogurt.";
  if (!any && hour >= 14) return "Nothing's logged yet today, so this assumes you haven't eaten.";
  return left.protein * 4 > left.kcal * 0.75 ? "That's a lot of protein for the calories left, so get what you can. A bit short is fine." : "";
}
