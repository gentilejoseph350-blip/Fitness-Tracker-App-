/* eating.ts — a plain look at how you've been eating: what's going well, what's missing, and what
   it's doing to your weight. It only goes by days you've logged in full, says so when there are
   too few, and never makes eating very little sound like a good thing. Nothing here is a telling
   off. data/eating.ts gathers the facts. Pure functions. */
import { aWeek, paceText, STEADY, tooFast, type Purpose, type Trend } from "./calories";

/** Full days needed before it says anything. */
export const ENOUGH = 4;
export interface EatenDay { date: string; kcal: number; protein: number; /** Saturday or Sunday. */ weekend: boolean; /** Fruit or veg the app can recognise. */ greens: boolean; /** Calories from drinks. */ drinks: number; /** Protein at breakfast, if any was logged. */ breakfast: number | null }
export interface EatingFacts {
  /** How many days it looks back over, the full ones, and how many more had something in them. */
  span: number; days: EatenDay[]; part: number;
  target: { kcal: number; protein: number } | null;
  /** A food you often have that's good for protein, and how much is in what you usually have. */
  helper: { name: string; protein: number } | null;
  purpose: Purpose | null; goalKg: number | null; weight: Trend | null;
}
export interface Point { id: string; /** For the top of the Food tab. */ short: string; title: string; text: string }
export interface Look { enough: boolean; days: number; kcal: number; protein: number; good: Point[]; missing: Point[]; goal: { title: string; text: string } | null; short: string; /** Said when a lot of days come to very little. */ care: string | null }

const n0 = (x: number) => Math.round(x).toLocaleString("en-GB"), n50 = (x: number) => n0(Math.max(50, Math.round(x / 50) * 50));
const mean = (xs: number[]) => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : 0);
const plural = (n: number, one: string) => n + " " + one + (n === 1 ? "" : "s"), outOf = (n: number, all: number) => (n === all ? "all " + n + " of your full days" : n + " of your " + all + " full days");

/** What would close a gap in protein: something you already have, or an ordinary food. */
function helpWith(gap: number, helper: EatingFacts["helper"]): string {
  if (helper && helper.protein >= gap * 0.5) return "Your usual " + helper.name.toLowerCase() + " has about " + n0(helper.protein) + " g.";
  return gap <= 10 ? "A pot of yogurt or a glass of milk would about cover it." : gap <= 20 ? "Two eggs and a glass of milk would about cover it." : gap <= 32 ? "A tin of tuna has about 27 g." : "A chicken breast has about 42 g.";
}
/** Calories count as on target within 5%, or 100 kcal for a small one. */
const near = (target: number) => Math.max(100, target * 0.05);

function goalFor(f: EatingFacts, kcal: number, protein: number): Look["goal"] {
  const t = f.weight, over = f.target ? kcal - f.target.kcal : 0, off = f.target ? near(f.target.kcal) : Infinity;
  if (!t) return { title: "Weigh in to see what it's doing", text: "With two or three weigh-ins a week for a few weeks, this can tell you how your eating is moving your weight." };
  const w = aWeek(t), steady = Math.abs(w) < STEADY, fits = over > off ? ", which fits with eating about " + n50(over) + " kcal a day over your target" : "";
  if (tooFast(t)) return { title: "Your weight is coming off quickly", text: "You're losing " + paceText(t) + ". That fast, you lose muscle as well as fat, so eat up to your target, or a bit over it." };
  if (f.purpose === "hold") {
    if (steady) return { title: "Your weight is steady", text: "It's staying at about " + t.kg.toFixed(1) + " kg, and that's what this part of your plan is for. You're eating about the right amount." };
    return w < 0 ? { title: "Your weight is coming down", text: "It's going down " + paceText(t) + ", while this part of your plan is about holding it. No harm done, and you've room to eat a bit more." }
      : { title: "Your weight is going up a little", text: "It's going up " + paceText(t) + fits + ". " + (fits ? "Getting closer to your target should level it off." : "Give it another week before you change anything, because water can do that.") };
  }
  if (f.goalKg != null && Math.abs(t.kg - f.goalKg) <= 0.5) return { title: "You're at your goal weight", text: "You're averaging " + t.kg.toFixed(1) + " kg. Eating about what you use now is what keeps you there." };
  if (f.purpose === "gain") {
    if (w >= STEADY) return w > t.kg * 0.005 ? { title: "It's going up quickly", text: "You're gaining " + paceText(t) + ". Slower than that, and more of it is muscle, so eating a little less is fine." } : { title: "It's working", text: "You're gaining " + paceText(t) + ", which is a good pace for building muscle." };
    return { title: "Your weight isn't going up yet", text: over < -off ? "You're eating about " + n50(-over) + " kcal a day under your target, so eating up to it is the first thing to try." : "Give it another week or two. If it still hasn't moved, your weekly check-in will suggest eating a bit more." };
  }
  if (f.purpose !== "lose") return { title: steady ? "Your weight is steady" : "Your weight is going " + (w < 0 ? "down" : "up"), text: (steady ? "It's staying at about " + t.kg.toFixed(1) + " kg." : "It's going " + (w < 0 ? "down " : "up ") + paceText(t) + ".") + " Tell the coach your goal and this can say whether that's what you want." };
  if (w <= -STEADY) {
    const weeks = f.goalKg != null && t.kg > f.goalKg ? (t.kg - f.goalKg) / -w : 0, when = weeks < 1 ? "" : weeks <= 10 ? "about " + plural(Math.round(weeks), "week") : weeks <= 78 ? "about " + plural(Math.round(weeks / 4.35), "month") : "";
    return { title: "It's working", text: "You're losing " + paceText(t) + ", which is a pace you can keep up." + (when ? " Keep that going and you'd reach " + f.goalKg + " kg in " + when + "." : "") + (f.target && protein < f.target.protein * 0.9 ? " More protein would help make sure it's fat you're losing." : "") };
  }
  if (steady) return { title: "Your weight is holding steady", text: "It's staying at about " + t.kg.toFixed(1) + " kg" + fits + ". " + (fits ? "Getting closer to it is the first thing to try, and small changes count." : over < -off ? "You've logged less than your target, so some food may not be getting logged. Oil, sauces, milk and drinks are the easy ones to miss." : "You're close to your target, so give it another week or two. Water can hide fat loss for a while.") };
  return { title: "Your weight has gone up a little", text: "It's going up " + paceText(t) + fits + ". " + (fits ? "Getting closer to it is the first thing to try, and small changes count." : "A salty meal, a hard week of training or more carbs can do that with water alone, so look again in a week.") };
}

/** What your recent eating looks like. With too few full days it only says how many there are. */
export function look(f: EatingFacts): Look {
  const d = f.days, n = d.length, kcal = mean(d.map((x) => x.kcal)), protein = mean(d.map((x) => x.protein)), good: Point[] = [], missing: Point[] = [], t = f.target;
  // Half-logged days are normal. If they're the whole story, that needs saying, whatever the goal is.
  const care = f.part >= 5 ? f.part + (n ? " more" : "") + " days have something in them but come to under 1,000 kcal. If that's just what got logged, no harm done. If it's all you ate, it's too little: eat up to your target, and talk to your GP if eating feels hard." : null;
  if (n < ENOUGH) {
    const more = ENOUGH - n;
    return { care, enough: false, days: n, kcal, protein, good, missing, goal: null, short: (n ? plural(n, "full day") + " logged in the last 2 weeks. " + (more === 1 ? "One more" : more + " more") : "Log " + ENOUGH + " full days") + " and you'll see how it's going." };
  }
  const say = (to: Point[], id: string, short: string, title: string, text: string) => { to.push({ id, short, title, text }); };
  const over = t ? kcal - t.kcal : 0, off = t ? near(t.kcal) : Infinity, low = kcal < 1500 || (!!t && kcal < t.kcal * 0.75);
  const ends = d.filter((x) => x.weekend), week = d.filter((x) => !x.weekend), both = ends.length >= 2 && week.length >= 3, jump = both ? mean(ends.map((x) => x.kcal)) - mean(week.map((x) => x.kcal)) : 0;
  const greens = d.filter((x) => x.greens).length, drinks = mean(d.map((x) => x.drinks)), early = d.flatMap((x) => x.breakfast ?? []), first = early.length >= 3 ? mean(early) : null, losing = !!f.weight && f.purpose === "lose" && aWeek(f.weight) <= -STEADY;

  // Eating far too little comes before anything else, whatever the goal is.
  if (low) say(missing, "low", "You're logging well under your target.", "You may not be eating enough", "You averaged " + n0(kcal) + " kcal a day" + (t ? ", and your target is " + n0(t.kcal) : "") + ". Maybe some food isn't getting logged. If that's all you've had, it's too little to train and recover on, and it costs you muscle, so eat up to your target. If you've lost your appetite, or eating feels hard, talk to your GP.");
  if (t) {
    const hit = d.filter((x) => x.protein >= t.protein * 0.95).length, gap = t.protein - protein;
    if (gap <= t.protein * 0.05) say(good, "protein", "Protein's on target.", "Your protein's on target", "You averaged " + n0(protein) + " g a day against a target of " + n0(t.protein) + ", and were on it or close on " + (hit === n ? "all " + n : hit + " of " + n) + " days. " + (f.purpose === "lose" ? "That's what keeps your muscle while you lose fat." : "That's what your muscles repair and grow with."));
    else if (gap > t.protein * 0.1) say(missing, "protein", gap > t.protein * 0.25 ? "Protein's quite short." : "Protein's a bit short.", "You're about " + n0(Math.round(gap / 5) * 5) + " g of protein short", "You averaged " + n0(protein) + " g a day, and your target is " + n0(t.protein) + " g. " + helpWith(gap, f.helper) + (first != null && first < 15 ? " Breakfast has the most room, with " + n0(first) + " g on average." : ""));
    if (Math.abs(over) <= off) say(good, "kcal", "Calories are on target.", "Your calories are about right", "You averaged " + n0(kcal) + " a day against a target of " + n0(t.kcal) + ". It's the average that counts, not any one day.");
    else if (over > 0) say(missing, "over", over > t.kcal * 0.15 ? "Calories are over target." : "Calories are a bit over.", "You're about " + n50(over) + " kcal a day over", "You averaged " + n0(kcal) + " against a target of " + n0(t.kcal) + ". " + (losing ? "You're losing weight at a good pace anyway, so there's no rush to cut back." : jump >= 300 ? "Most of it comes at the weekend: " + n0(mean(ends.map((x) => x.kcal))) + " a day, against " + n0(mean(week.map((x) => x.kcal))) + " in the week." : drinks >= 200 ? "Drinks are about " + n50(drinks) + " of that, which is the easiest place to start." : "One smaller portion or one less snack a day would about cover it."));
    else if (!low) say(missing, "under", "You're eating under your target.", "You're about " + n50(-over) + " kcal a day under", "You averaged " + n0(kcal) + " against a target of " + n0(t.kcal) + ". Now and then that's fine. Every day, it makes it harder to train, sleep and keep your muscle, so eat up to it.");
  }
  if (greens >= n * 0.7) say(good, "greens", "Plenty of fruit and veg.", "There's fruit or veg most days", "It's in " + outOf(greens, n) + ". It fills you up for very few calories.");
  else if (greens < n * 0.5) say(missing, "greens", "Not much fruit or veg.", "There's not much fruit or veg", (greens ? "It shows up in " + outOf(greens, n) : "None shows up in your " + n + " full days") + ", not counting what's inside a mixed dish. The NHS suggests 5 portions a day. One with lunch and one with dinner is a good start.");
  if (both && !low && Math.abs(jump) < kcal * 0.08 && over <= off) say(good, "weekends", "Weekends are steady.", "Your weekends match your weekdays", "You eat about the same on both, which is the bit most people find hardest.");
  if (n >= f.span * 0.75) say(good, "logging", "You're logging most days.", "You log most days", "That's " + n + " full days out of " + f.span + ", so these figures are worth going by.");
  else if (n < f.span * 0.6) say(missing, "gaps", "Some days aren't logged.", "Some days aren't logged", f.span - n + " of the last " + f.span + " days have little or nothing in them. The more there are, the surer this gets.");
  if (drinks >= 200 && !missing.some((m) => m.id === "over")) say(missing, "drinks", "Drinks add up.", "Drinks add up", "They come to about " + n50(drinks) + " kcal a day. That's fine if you enjoy them, and it's the easiest place to find room if you want some.");
  if (!good.length) say(good, "started", "You're keeping a record.", "You're keeping a record", n + " full days is enough to see what's going on, and that's the hardest part.");
  const best = good.slice(0, 3), worst = missing.slice(0, 3), first1 = worst[0]?.id === "low" ? "" : best[0].short + " ";
  return { care, enough: true, days: n, kcal, protein, good: low ? best.filter((g) => g.id !== "weekends") : best, missing: worst, goal: goalFor(f, kcal, protein), short: (first1 + (worst[0]?.short || best[1]?.short || "Nothing stands out as missing.")).trim() };
}

const YES = /\b(apples?|bananas?|oranges?|satsumas?|pears?|grapes?|\w*berr(y|ies)|kiwis?|mango(es)?|melon|pineapple|peach(es)?|plums?|cherr(y|ies)|fruit|grapefruit|avocados?|guacamole|broccoli|carrots?|peas|sweetcorn|corn on the cob|(green|baked|kidney|black|butter|runner|broad) beans?|lentils?|chickpeas?|tomato(es)?|cucumber|lettuce|mushrooms?|spinach|salad|coleslaw|onions?|courgettes?|aubergine|cauliflower|cabbage|kale|sprouts?|asparagus|leeks?|celery|beetroot|squash|swede|parsnips?|veg|vegetables?|stir[- ]?fry|peppers?|ratatouille)\b/i;
const NO = /\b(juice|cola|jam|jelly|cereal|bar|fibre|yogh?urt|ice cream|cake|muffin|pie|crisps?|chips|ketchup|sauce|sweets|gum|cider|wine|squash drink|cordial|shake|milkshake|smoothie|flavou?r(ed)?|protein)\b/i;
/** Whether a food's name says it's fruit or veg. A mixed dish usually can't tell you. */
export const isGreens = (name: string) => YES.test(name) && !NO.test(name);
