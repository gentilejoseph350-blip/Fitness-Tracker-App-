/* The smarter Food tab: what you could eat next, how you've been eating, and why your calorie
   target is what it is. The rules are tried one at a time, then the whole thing against 9 weeks
   of made-up data. */
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database);
import { db } from "./fixtures/memory-db";
import { settled, start } from "./fixtures/start";
import { buildContext } from "../src/coach/context";
import { lookAt, targetFacts, targetNow } from "../src/data/eating";
import { foodOn, loadUkFoods } from "../src/data/foodList";
import { addIdea, forgetNotForMe, ideasFor, notForMe } from "../src/data/mealIdeas";
import { SIMPLE_MEALS } from "../src/data/simpleMeals";
import * as Store from "../src/data/store";
import type { FoodEntry, Meal, MealItem } from "../src/data/tables";
import { explain, purposeOf, targetNews, usedADay, type TargetFacts } from "../src/lib/calories";
import { addDays } from "../src/lib/dates";
import { isGreens, look, type EatenDay, type EatingFacts } from "../src/lib/eating";
import { eatenBefore, leaveOut, mealTitle, nextMeal, pickIdeas, roomFor, roomText, type Candidate, type When } from "../src/lib/mealIdeas";
import { advise, targetAdvice, type WeekFacts } from "../src/lib/review";

const TODAY = "2027-03-25", SHAME = /\b(bad|cheat\w*|naughty|guilt\w*|fail\w*|lazy|junk|should have|shame|sin|blew|blown|disappoint\w*)\b/i;
const item = (name: string, kcal: number, protein: number, ref = ""): MealItem => ({ name, brand: "", amount: 100, unit: "g", kcal, protein, carbs: 10, fat: 5, estimated: false, ref });
const entry = (date: string, meal: Meal, i: MealItem): FoodEntry => ({ ...i, id: date + meal + i.name, date, meal, source: "app", note: "", createdAt: date + "T12:00:00Z" });

// ---------------- what you could eat ----------------
describe("what's left, and which meal it's for", () => {
  test("the next meal you haven't logged, then a snack", () => {
    expect([nextMeal(8, new Set()), nextMeal(8, new Set<Meal>(["breakfast"])), nextMeal(13, new Set()), nextMeal(16, new Set<Meal>(["lunch"])), nextMeal(19, new Set<Meal>(["dinner"])), nextMeal(22, new Set())]).toEqual(["breakfast", "lunch", "lunch", "dinner", "snacks", "snacks"]);
  });
  test("lunch leaves room for dinner, and dinner gets most of what's left", () => {
    const lunch = roomFor("lunch", { kcal: 2000, protein: 140 }, 13, new Set<Meal>(["breakfast"])), dinner = roomFor("dinner", { kcal: 1200, protein: 80 }, 18, new Set<Meal>(["breakfast", "lunch"]));
    expect(Math.round(lunch.want.kcal)).toBe(800); expect(dinner.want.kcal).toBeGreaterThan(900); expect(roomFor("dinner", { kcal: 1200, protein: 80 }, 18, new Set<Meal>(["snacks"])).want.kcal).toBe(1100);
    expect(roomFor("snacks", { kcal: 1500, protein: 80 }, 22, new Set<Meal>(["dinner"])).want).toEqual({ kcal: 400, protein: 35 });   // a snack stays a snack
    expect(roomFor("dinner", { kcal: -200, protein: 0 }, 18, new Set())).toMatchObject({ kcal: 0, want: { kcal: 0 } });
  });
});

describe("choosing meals", () => {
  const c = (id: string, kcal: number, protein: number, more: Partial<Candidate> = {}): Candidate => ({ id, name: id, items: [item(id, kcal, protein)], from: "new", when: ["dinner"], times: 0, last: null, known: 0, ...more });
  const room = (kcal: number, protein: number, when: When = "dinner") => roomFor(when, { kcal, protein }, 18, new Set<Meal>(["breakfast", "lunch", "snacks"])), pick = (all: Candidate[], kcal: number, protein: number, when: When = "dinner") => pickIdeas(all, room(kcal, protein, when), when, TODAY);
  test("never more than you've got left, and nothing tiny for a meal", () => {
    const got = pick([c("huge", 1300, 90), c("right", 600, 45), c("tiny", 60, 2)], 700, 50);
    expect(got.map((i) => i.id)).toEqual(["right"]); expect(got.every((i) => i.kcal <= 700)).toBe(true);
    for (let kcal = 80; kcal < 2500; kcal += 90) for (const when of ["breakfast", "lunch", "dinner", "snacks"] as const) for (const i of pick([c("a", 420, 30), c("b", 900, 60), c("s", 90, 9, { when: ["snacks"] })], kcal, 60, when)) expect(i.kcal).toBeLessThanOrEqual(kcal);
  });
  test("your own meals win over a new one that fits just as well", () => {
    expect(pick([c("new", 600, 45), c("yours", 600, 45, { from: "yours", times: 3, known: 1 }), c("saved", 590, 45, { from: "saved", known: 1 })], 640, 50).map((i) => i.id).slice(0, 2).sort()).toEqual(["saved", "yours"]);
    expect(pick([c("strange", 600, 45), c("familiar", 600, 45, { known: 1 })], 640, 50)[0].id).toBe("familiar");
  });
  test("short on protein, the higher protein meal comes first", () => { expect(pick([c("pasta", 620, 15), c("chicken", 560, 50)], 700, 55)[0].id).toBe("chicken"); });
  test("not much left: something small instead of no idea at all", () => {
    expect(pick([c("dinner", 600, 40), c("yogurt", 120, 15, { when: ["snacks"] })], 250, 40).map((i) => i.id)).toEqual(["yogurt"]);
    expect(pick([c("yogurt", 60, 6, { when: ["snacks"] })], 70, 10)).toEqual([]);
  });
  test("a new idea can come as a bigger plate, in amounts you'd weigh out", () => {
    const [big] = pick([c("rice", 600, 40)], 1100, 70); expect(big).toMatchObject({ id: "rice:big", name: "rice, large", kcal: 900 }); expect(big.items[0].amount).toBe(150);
  });
  test("a mix, not five versions of the same thing", () => {
    const chicken = item("Chicken", 200, 40, "uk:1"), all = ["a", "b", "c", "d"].map((id, n) => c(id, 0, 0, { items: [chicken, item("side " + n, 350, 5)] }));
    expect(pick([...all, c("fish", 550, 38)], 640, 50).map((i) => i.id)).toContain("fish"); expect(pick(all, 640, 50)).toHaveLength(2);
  });
});

describe("what you've had before", () => {
  const wrap = item("Tortilla wrap", 177, 5), chicken = item("Chicken breast, grilled", 192, 42), diary = [entry("2027-03-20", "lunch", chicken), entry("2027-03-20", "lunch", wrap), entry("2027-03-22", "lunch", { ...wrap, amount: 124, kcal: 354 }), entry("2027-03-22", "lunch", chicken), entry("2027-03-22", "drinks", item("Lager", 200, 1)), entry("2027-03-23", "dinner", item("Quick add", 500, 0)), entry("2026-11-01", "dinner", item("Old stew", 500, 30))];
  test("the same foods are the same meal, with the amounts you had last time", () => {
    const got = eatenBefore(diary, "2027-01-25"), meal = got.find((x) => x.items.length === 2)!;
    expect(meal).toMatchObject({ name: "Tortilla wrap and chicken breast", times: 2, last: "2027-03-22", when: ["lunch"] }); expect(meal.items.find((i) => i.name === "Tortilla wrap")!.amount).toBe(124);
    expect(got.map((x) => x.name)).not.toContain("Quick add"); expect(got.map((x) => x.name)).not.toContain("Old stew"); expect(got.some((x) => /Lager/.test(x.name))).toBe(false);
    expect(got.find((x) => x.name === "Chicken breast, grilled")).toMatchObject({ when: ["snacks"], times: 2 });   // on its own it does as a snack
  });
  test("names stay short", () => { expect(mealTitle(["A", "B", "C", "D", "E"].map((n, i) => item(n + "x, cooked", 500 - i, 1)))).toBe("Ax, bx, cx and 2 more"); });
});

describe("foods to leave out", () => {
  test("an allergy or a dislike the coach was told about", () => {
    const nuts = leaveOut(["Allergic to nuts and shellfish"], []); expect([nuts("Peanut butter"), nuts("Prawns, cooked"), nuts("Almonds"), nuts("Chicken breast, grilled")]).toEqual([true, true, true, false]);
    const veg = leaveOut(["I'm vegetarian"], []); expect([veg("Ham"), veg("Tuna, tinned in brine, drained"), veg("Quorn pieces"), veg("Cheddar")]).toEqual([true, true, false, false]);
    expect(leaveOut(["I don't eat fish"], [])("Salmon, baked")).toBe(true); expect(leaveOut(["Coeliac"], [])("Wholemeal toast")).toBe(true); expect(leaveOut(["lactose intolerant"], [])("Fat free yogurt, plain")).toBe(true);
  });
  test("liking something isn't a reason to leave it out", () => { expect(leaveOut(["Loves fish and eggs", "Trains at 6am"], [])("Salmon, baked")).toBe(false); });
  test("no meat if nothing you log has any", () => {
    const veg = Array.from({ length: 24 }, (_, i) => ["Quorn sausage", "Tofu", "Baked beans", "Cheddar"][i % 4]); expect(leaveOut([], veg)("Chicken breast, grilled")).toBe(true); expect(leaveOut([], [...veg, "Ham"])("Chicken breast, grilled")).toBe(false); expect(leaveOut([], veg.slice(0, 5))("Ham")).toBe(false);
  });
});

test("the ready-made meals: every food exists, and each comes to a sensible amount", () => {
  const uk = new Map((JSON.parse(fs.readFileSync("src/data/ukFoods.json", "utf8")) as [string, string, number, number | null][]).map((r) => [r[0], r]));
  expect(new Set(SIMPLE_MEALS.map((m) => m[0])).size).toBe(SIMPLE_MEALS.length);
  for (const [id, name, when, foods] of SIMPLE_MEALS) {
    const kcal = foods.reduce((n, [code, g]) => { expect(uk.has(code), id + " " + code).toBe(true); return n + (uk.get(code)![2] * g) / 100; }, 0), protein = foods.reduce((n, [code, g]) => n + ((uk.get(code)![3] || 0) * g) / 100, 0);
    if (when[0] === "snacks") expect(kcal, name).toBeLessThan(300); else { expect(kcal, name).toBeGreaterThan(220); expect(kcal, name).toBeLessThan(750); }
    if (when.includes("dinner")) expect(protein, name).toBeGreaterThanOrEqual(20);
  }
  for (const when of ["breakfast", "lunch", "dinner", "snacks"] as const) expect(SIMPLE_MEALS.filter((m) => m[2].includes(when)).length, when).toBeGreaterThanOrEqual(8);
});
test("what it says when there's little or nothing left is kind", () => {
  expect(roomText({ kcal: -400, protein: 0 }, true, 20)).toMatch(/that's OK.*eat as normal tomorrow/); expect(roomText({ kcal: 20, protein: 40 }, true, 20)).toMatch(/calories done.*fine for one day/);
  expect(roomText({ kcal: 2300, protein: 160 }, false, 18)).toMatch(/Nothing's logged yet today/); expect(roomText({ kcal: 300, protein: 70 }, true, 19)).toMatch(/A bit short is fine/); expect(roomText({ kcal: 900, protein: 60 }, true, 18)).toBe("");
});

// ---------------- how you've been eating ----------------
const day = (i: number, more: Partial<EatenDay> = {}): EatenDay => ({ date: addDays(TODAY, -i), kcal: 2300, protein: 160, weekend: i % 7 === 4 || i % 7 === 5, greens: i % 5 !== 0, drinks: 40, breakfast: 25, ...more });
const facts = (more: Partial<EatingFacts> = {}, each: Partial<EatenDay> = {}, n = 12): EatingFacts => ({ span: 14, days: Array.from({ length: n }, (_, i) => day(i + 1, each)), part: 0, target: { kcal: 2300, protein: 160 }, helper: null, purpose: "lose", goalKg: 78, weight: { kg: 81, was: 82.2, weeks: 3 }, ...more });
const ids = (f: EatingFacts) => { const l = look(f); return { good: l.good.map((p) => p.id), missing: l.missing.map((p) => p.id) }; };

describe("how you've been eating", () => {
  test("too few full days: it says so, and nothing else", () => {
    expect(look(facts({}, {}, 3))).toMatchObject({ enough: false, good: [], missing: [], goal: null, short: "3 full days logged in the last 2 weeks. One more and you'll see how it's going." });
    expect(look(facts({}, {}, 0)).short).toBe("Log 4 full days and you'll see how it's going."); expect(look(facts({}, {}, 4)).enough).toBe(true);
  });
  test("all well: what's going well comes from the figures, and nothing's made up as missing", () => {
    const l = look(facts()); expect(ids(facts())).toEqual({ good: ["protein", "kcal", "greens"], missing: [] });
    expect(l.good[0].text).toMatch(/^You averaged 160 g a day against a target of 160, and were on it or close on all 12 days/); expect(l.short).toBe("Protein's on target. Calories are on target.");
  });
  test("short on protein: how much, and something you already eat that would help", () => {
    const l = look(facts({ helper: { name: "Whey shake", protein: 24 } }, { protein: 118, breakfast: 8 })); expect(l.missing[0]).toMatchObject({ id: "protein", title: "You're about 40 g of protein short" });
    expect(l.missing[0].text).toMatch(/Your usual whey shake has about 24 g\. Breakfast has the most room, with 8 g on average\./); expect(look(facts({}, { protein: 118 })).missing[0].text).toMatch(/A chicken breast has about 42 g/);
  });
  test("over: where it comes from, without a telling-off", () => {
    const f = facts({ weight: null }); f.days = f.days.map((d) => (d.weekend ? { ...d, kcal: 3500 } : { ...d, kcal: 2350 })); expect(look(f).missing[0].text).toMatch(/Most of it comes at the weekend: 3,500 a day, against 2,350 in the week/);
    expect(look(facts({ weight: null }, { kcal: 2700, drinks: 350 })).missing[0].text).toMatch(/Drinks are about 350 of that/);
    expect(look(facts({}, { kcal: 2700 })).missing[0].text).toMatch(/losing weight at a good pace anyway, so there's no rush to cut back/);
  });
  test("eating very little is never praised, whatever the goal", () => {
    for (const purpose of ["lose", "hold", "gain", null] as const) {
      const l = look(facts({ purpose }, { kcal: 1300, protein: 160 })); expect(l.missing[0]).toMatchObject({ id: "low", title: "You may not be eating enough" }); expect(l.missing[0].text).toMatch(/eat up to your target.*GP/);
      expect(l.short).toBe("You're logging well under your target."); expect(l.good.map((g) => g.id)).not.toContain("kcal"); expect(l.missing.map((m) => m.id)).not.toContain("under");
    }
    expect(look(facts({ target: null }, { kcal: 1400 })).missing[0].id).toBe("low"); expect(look(facts({}, { kcal: 1700 })).missing[0].id).toBe("low"); expect(look(facts({}, { kcal: 2100 })).missing[0].id).toBe("under");
    expect(look(facts({ part: 9 }, {}, 1)).care).toMatch(/9 more days.*too little.*GP/); expect(look(facts({ part: 3 })).care).toBeNull();
  });
  test("fruit and veg, drinks and gaps", () => {
    expect(look(facts({}, { greens: false })).missing[0].text).toMatch(/^None shows up in your 12 full days, not counting what's inside a mixed dish/); expect(ids(facts({}, { drinks: 260 })).missing).toEqual(["drinks"]);
    expect(ids(facts({}, {}, 7)).missing).toEqual(["gaps"]); expect(ids(facts({}, {}, 12)).good).not.toContain("logging");   // only the best three are said
    expect(["Apple", "Green salad", "Baked beans", "Cherry tomatoes", "Mixed berries", "Broccoli, boiled"].every(isGreens)).toBe(true); expect(["Orange juice", "Apple pie", "Strawberry yoghurt", "Jam", "Chicken breast", "Banana protein shake", "Cream of tomato sauce"].some(isGreens)).toBe(false);
  });
  test("what it means for your goal", () => {
    const goal = (more: Partial<EatingFacts>, each: Partial<EatenDay> = {}) => look(facts(more, each)).goal!, at = (kg: number, was: number) => ({ weight: { kg, was, weeks: 3 } });
    expect(goal({ goalKg: 78.6 })).toEqual({ title: "It's working", text: "You're losing about 0.4 kg a week, which is a pace you can keep up. Keep that going and you'd reach 78.6 kg in about 6 weeks." });
    expect(goal({ weight: null }).title).toBe("Weigh in to see what it's doing"); expect(goal(at(81, 84.6)).text).toMatch(/1\.2 kg a week.*eat up to your target/);
    expect(goal(at(81, 81.1), { kcal: 2700 }).text).toMatch(/fits with eating about 400 kcal a day over your target/); expect(goal(at(81, 81.1), { kcal: 2050 }).text).toMatch(/some food may not be getting logged/); expect(goal(at(81, 81.1)).text).toMatch(/give it another week or two/);
    expect(goal({ purpose: "hold", ...at(98, 98.1) }).text).toMatch(/that's what this part of your plan is for/); expect(goal({ purpose: "hold", ...at(97, 98.1) }).text).toMatch(/room to eat a bit more/);
    expect(goal({ purpose: "gain", goalKg: 85, ...at(81.6, 81) }).title).toBe("It's working"); expect(goal({ ...at(78.2, 78.9) }).title).toBe("You're at your goal weight");
  });
  test("plain and kind, every way round", () => {
    for (const kcal of [1200, 1900, 2300, 2600, 3400]) for (const protein of [60, 120, 160]) for (const purpose of ["lose", "hold", "gain", null] as const) for (const was of [78, 81, 82.2, 86]) for (const greens of [true, false]) for (const n of [3, 5, 12]) {
      const l = look(facts({ purpose, weight: { kg: 81, was, weeks: 3 } }, { kcal, protein, greens, drinks: kcal / 9 }, n)), words = [l.short, l.care, l.goal?.title, l.goal?.text, ...[...l.good, ...l.missing].flatMap((p) => [p.title, p.text])].filter(Boolean) as string[];
      expect(l.good.length).toBeLessThanOrEqual(3); expect(l.missing.length).toBeLessThanOrEqual(3); if (l.enough) expect(l.good.length).toBeGreaterThan(0);
      for (const w of words) { expect(w).not.toMatch(SHAME); expect(w).not.toMatch(/undefined|NaN|null|—|  /); }
    }
  });
});

// ---------------- the calorie target ----------------
const at = (kg: number, was: number, weeks = 3) => ({ kg, was, weeks });
const target = (more: Partial<TargetFacts> = {}): TargetFacts => ({ today: "2027-02-20", kcal: 2500, average: false, purpose: "lose", moved: { on: "2027-01-04", was: 2800, days: 47, phase: "Cut 1" }, next: null, before: at(98.1, 98.2), since: at(96.2, 98.1, 6), now: at(96.2, 97.2), eaten: 2480, ...more });
describe("why your calorie target is what it is", () => {
  test("what your weight was doing when it changed, and since", () => {
    const { title, lines } = explain(target()); expect(title).toBe("2,500 kcal a day");
    expect(lines[0]).toBe("It went down from 2,800 on Mon 4 Jan, when Cut 1 started. Your weight had stayed at about 98.1 kg, so eating a bit less is what gets it moving.");
    expect(lines[1]).toBe("Since then you've lost about 0.3 kg a week, so it's doing its job."); expect(lines[2]).toMatch(/averaged about 2,480 kcal a day.*you use about 2,850, so 2,500 should take off about 0\.3 kg a week\. It's an estimate/);
  });
  test("you changed it yourself, up or down", () => {
    expect(explain(target({ kcal: 2700, moved: { on: "2027-02-20", was: 2500, days: 0, phase: null }, before: at(94, 98) })).lines).toEqual(["It went up from 2,500 today, when you changed it. You'd been losing about 1.3 kg a week, and that fast costs you muscle.", "Give it two weeks before you judge it. Your weight jumps about from day to day, mostly with water."]);
    expect(explain(target({ moved: { on: "2027-01-04", was: 2800, days: 47, phase: null }, before: null })).lines[0]).toMatch(/when you changed it\. There weren't enough weigh-ins/);
  });
  test("a change that's coming, and when not to bother with it", () => {
    const next = { on: "2027-03-01", kcal: 2400, phase: "Cut 2", purpose: "lose" as const }, last = (f: TargetFacts) => explain(f).lines.at(-1)!;
    expect(last(target({ next }))).toBe("On Mon 1 Mar it goes down to 2,400, when Cut 2 starts. You're already losing about 0.3 kg a week. A lighter body uses a bit less, so this keeps it going.");
    expect(last(target({ next, now: at(92, 96) }))).toMatch(/already losing about 1\.3 kg a week\. If that's still true by then, stay on 2,500 instead/); expect(last(target({ next: { ...next, kcal: 2200 }, now: at(98, 98.1) }))).toMatch(/steady at about 98\.0 kg now.*300 kcal a day is about 0\.3 kg a week/);
    expect(last(target({ next: { ...next, kcal: 2800, purpose: "hold" } }))).toMatch(/goes up to 2,800.*hold your weight/);
  });
  test("only what you really ate can say whether it works", () => {
    const line = (eaten: number, now = at(96.2, 97.2)) => explain(target({ eaten, now })).lines[2];
    expect(line(2100)).toMatch(/which is 400 under it.*Eat up to it if you're hungry or tired/); expect(line(2100, at(98, 98.1))).toMatch(/some food may not be getting logged/); expect(line(3000)).toMatch(/500 over it, and you're still losing\. So you may not need to eat as little/); expect(explain(target({ eaten: 2100 })).lines[1]).toBe("Since then you've lost about 0.3 kg a week.");
    expect(explain(target({ eaten: null })).lines).toHaveLength(2); expect(usedADay(2500, at(97, 98.2, 3))).toBe(2950); expect(usedADay(500, at(97, 97))).toBeNull();
  });
  test("a plan that holds your weight is explained as one", () => {
    expect(explain(target({ kcal: 2800, average: true, purpose: "hold", moved: null, before: null, since: null, now: at(98.1, 98.2), eaten: 2760 }))).toMatchObject({ title: "2,800 kcal a day, averaged over the week", lines: [expect.stringMatching(/^It's been the same since your plan started\. This part of your plan is for holding your weight\. So far your weight has stayed at about 98\.1 kg, which is the idea\.$/), expect.stringContaining("hold you about where you are")] });
    expect([purposeOf({ name: "Reset", aim: "Hold 97–99 kg, rebuild the habit" }, 98, 92), purposeOf({ name: "Christmas week", aim: "Enjoy it" }, 98, 92), purposeOf({ name: "Cut 1", aim: "Lose 0.3–0.4 kg a week" }, 98, 92), purposeOf({ name: "Final block", aim: "Land at 92–93 kg" }, 95, 92.5), purposeOf({ name: "Block 3", aim: "" }, null, null), purposeOf({ name: "Off season", aim: "Build muscle" }, 80, 80)]).toEqual(["hold", "hold", "lose", "lose", null, "gain"]);
  });
  test("the news on the Food tab: a week before a change and a week after", () => {
    const next = { on: "2027-03-01", kcal: 2400, phase: "Cut 2", purpose: "lose" as const };
    expect(targetNews(target({ next, today: "2027-02-24" }), 5)).toBe("Your target goes down to 2,400 on Mon 1 Mar."); expect(targetNews(target({ next, today: "2027-02-28" }), 1)).toBe("Your target goes down to 2,400 tomorrow."); expect(targetNews(target({ next }), 9)).toBeNull();
    expect(targetNews(target({ moved: { on: "2027-02-18", was: 2800, days: 2, phase: "Cut 1" } }), null)).toBe("Your target went down from 2,800 on Thu 18 Feb.");
  });
});

describe("the weekly check-in and calories", () => {
  const f: WeekFacts = { week: "2027-03-01", today: "2027-03-08", plan: true, endsOn: "2027-05-02", started: true, sessions: 6, aim: 6, floor: 4, missed: 0, kg: 81, kg2: 81, kg3: 81.1, goalKg: 78, food: { days: 6, kcal: 2290, protein: 155 }, targets: { kcal: 2300, protein: 160, steps: 10000 }, usesFood: true, sleep: 7.2, nights: 7, hr: 54, hrUsual: 54, hrv: 62, hrvUsual: 61, hardWeeks: 2, grind: 0.2, stuck: [], pressure: null };
  test("nothing on the scales for three weeks: a small change, unless holding is the point", () => {
    expect(advise(f)).toMatchObject({ id: "flat", choices: [{ label: "Take off 150 kcal a day" }, { label: "Walk more instead" }, {}] }); expect(targetAdvice(f)!.id).toBe("flat"); expect(advise({ ...f, hold: true }).id).toBe("carry_on");
  });
  test("it never lowers a target twice in two weeks, or just before the plan does", () => {
    expect(advise({ ...f, kcalMoved: { days: 6, by: -150 } }).id).toBe("carry_on"); expect(advise({ ...f, kcalMoved: { days: 15, by: -150 } }).id).toBe("flat");
    expect(advise({ ...f, kcalNext: { days: 10, by: -100 } }).id).toBe("carry_on"); expect(advise({ ...f, kcalNext: { days: 30, by: -100 } }).id).toBe("flat"); expect(targetAdvice({ ...f, kcalMoved: { days: 1, by: -150 } })).toBeNull();
  });
  test("already eating well under it: log everything first, with no lower target on offer", () => {
    const a = advise({ ...f, food: { days: 6, kcal: 1950, protein: 155 } }); expect(a.id).toBe("log_all"); expect(a.why).toMatch(/already under your target of 2,300, so a lower target wouldn't help/); expect(a.choices.some((c) => c.do.what === "targets" && c.do.fields.kcal)).toBe(false);
  });
  test("it never goes under 1,500, and going too fast means eating more", () => {
    expect(advise({ ...f, food: { days: 6, kcal: 1590, protein: 155 }, targets: { kcal: 1600, protein: 160, steps: 9000 } }).choices.map((c) => c.label)).toEqual(["Walk more instead", "Leave the plan as it is"]);
    const fast = { ...f, kg: 81, kg2: 83.6 }; expect(targetAdvice(fast)!.choices[0]).toMatchObject({ label: "Add 200 kcal a day", do: { fields: { kcal: 2500 } } }); expect(targetAdvice({ ...fast, kcalMoved: { days: 5, by: 200 } })).toBeNull(); expect(targetAdvice({ ...fast, kcalMoved: { days: 5, by: -100 } })!.id).toBe("too_fast");
  });
});

// ---------------- against 9 weeks of made-up data ----------------
describe("on the Food tab", () => {
  beforeEach(async () => { vi.useFakeTimers({ toFake: ["Date"] }); await loadUkFoods(); });
  afterAll(() => vi.useRealTimers());
  test("ideas come from what you've had, fit what's left, and go in the diary with an undo", async () => {
    await start(TODAY);
    const got = ideasFor(TODAY, 18)!, before = foodOn(TODAY).length; expect(got.when).toBe("dinner"); expect(got.left.kcal).toBeGreaterThan(900);
    expect(got.ideas[0]).toMatchObject({ from: "yours" }); expect(got.ideas.map((i) => i.name)).toContain("Chilli and rice"); expect(got.ideas.some((i) => i.from === "new")).toBe(true); expect(got.ideas.every((i) => i.kcal <= got.left.kcal)).toBe(true);
    const { entries, undo } = addIdea(got.ideas[0], got.when, TODAY); await settled(); expect(foodOn(TODAY)).toHaveLength(before + entries.length); expect(db.tables.food_entries.filter((e) => e.eaten_on === TODAY && e.meal === "dinner")).toHaveLength(entries.length);
    expect(ideasFor(TODAY, 18)!.when).toBe("snacks"); undo(); await settled(); expect(foodOn(TODAY)).toHaveLength(before);
  });
  test("one you don't fancy stays away until you bring it back, and the setting is saved", async () => {
    await start(TODAY);
    const id = ideasFor(TODAY, 18)!.ideas[0].id; notForMe(id); await settled(); expect(ideasFor(TODAY, 18)!.ideas.map((i) => i.id)).not.toContain(id); expect(ideasFor(TODAY, 18)!.hidden).toBe(1);
    expect((db.tables.user_settings[0].prefs as { notMe: string[] }).notMe).toEqual([id]); await Store.load({ id: "me" } as never); expect(Store.prefs().notMe).toEqual([id]); forgetNotForMe(); expect(ideasFor(TODAY, 18)!.ideas.map((i) => i.id)).toContain(id);
  });
  test("a nut allergy in your notes keeps nuts out of the new ideas", async () => {
    await start(TODAY); Store.setCoachNotes("Allergic to nuts."); for (const when of ["breakfast", "snacks"] as const) for (const i of ideasFor(TODAY, 8, when)!.ideas) expect(i.items.map((x) => x.name).join()).not.toMatch(/nut|almond|granola/i);
  });
  test("how you've been eating, and the coach is told the same", async () => {
    await start(TODAY);
    const l = lookAt(TODAY), t = targetNow(TODAY)!; expect(l.enough).toBe(true); expect(l.days).toBeGreaterThanOrEqual(11); expect(Math.round(l.kcal)).toBe(2040); expect(l.missing.length + l.good.length).toBeGreaterThan(1); expect(t.title).toBe("2,300 kcal a day"); expect(t.lines[0]).toMatch(/^It went down from 2,600 on .*when Phase two started/);
    const told = buildContext(); expect(told).toContain("What the app says about the last 14 days, from " + l.days + " full days: 2040 kcal"); expect(told).toContain("Why the app says the target is 2,300 kcal a day: It went down from 2,600");
  });
  test("with nothing logged it says so, and still explains the target", async () => {
    await start(TODAY, { food: false }); expect(lookAt(TODAY)).toMatchObject({ enough: false, short: "Log 4 full days and you'll see how it's going." }); expect(targetFacts(TODAY)!.eaten).toBeNull(); expect(targetNow(TODAY)!.lines.length).toBeGreaterThan(0); expect(ideasFor(TODAY, 18)!.ideas.every((i) => i.from === "new")).toBe(true); expect(ideasFor(TODAY, 18)!.say).toMatch(/Nothing's logged yet/);
  });
  test("changing the target there makes one undoable change, and then it's left alone for two weeks", async () => {
    await start(TODAY, {}, (d) => { d.rows.bodyweight.forEach((b, i) => { b.weight_kg = 82 + (i % 2) * 0.1; }); d.rows.food_entries.forEach((e) => { if (e.meal === "dinner") e.kcal = 1010; }); });
    const a = targetNow(TODAY)!.advice!; expect(a).toMatchObject({ id: "flat" });
    const { carryOut } = await import("../src/data/suggest"), { said, undo } = carryOut("calories", a.choices[0].do); await settled(); expect(said).toBe("Your target is now 2,150 kcal"); expect(targetNow(TODAY)).toMatchObject({ title: "2,150 kcal a day", advice: null, news: "Your target went down from 2,300 today." }); expect(targetNow(TODAY)!.lines[0]).toMatch(/today, when you changed it\. Your weight had stayed at about 82\.\d kg/);
    undo(); await settled(); expect(targetNow(TODAY)!.title).toBe("2,300 kcal a day"); expect(targetNow(TODAY)!.advice!.id).toBe("flat");
  });
});
