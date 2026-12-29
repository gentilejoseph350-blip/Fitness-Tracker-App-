import { describe, expect, test } from "vitest";
import { examplePlan } from "./fixtures/example-plan.mjs";
import { aWeek, changeProblem, describeChange, oftenText, parsePlanFile, planAt, planProblem, quota, schemeText, snapshotOf, weekOf, weekOn, type ChangeBody, type Exercise, type PlanChange } from "../src/lib/plan";
import { nextTarget, setsText, suggest, weekAhead, weekAverage, type Done } from "../src/lib/training";
import { addDays } from "../src/lib/dates";

const START = "2027-02-01"; // a Monday
const plan = examplePlan(START);
const press: Exercise = { name: "Leg press", sets: 3, min: 8, max: 12, unit: "reps", load: "kg", inc: 5 };
let n = 0;
const change = (body: ChangeBody, from: string, to: string | null = null): PlanChange =>
  ({ ...body, id: "c" + ++n, planId: plan.id, from, to, summary: "", source: "app", undoneAt: null, createdAt: "2027-02-01T00:00:0" + n + "Z" }) as PlanChange;
const swap = (exercise: Exercise): ChangeBody => ({ kind: "set_exercise", payload: { session: "legs-a", item: "squat", exercise } });
const first = (changes: PlanChange[], date: string) => snapshotOf(planAt(plan, changes, date), "legs-a", date)!.items[0].name;

describe("reading a plan file", () => {
  test("accepts a good plan and explains a bad one", () => {
    expect(planProblem(plan)).toBeNull();
    expect(parsePlanFile(JSON.stringify({ app: "fat2fit", kind: "plan", plan })).name).toBe("Example plan");
    expect(() => parsePlanFile("{")).toThrow(/valid JSON/);
    expect(() => parsePlanFile(JSON.stringify({ app: "training-ledger" }))).toThrow(/data export/);
    const gap = structuredClone(plan); gap.phases[1].from = addDays(gap.phases[1].from, 1);
    expect(planProblem(gap)).toMatch(/doesn't follow/);
  });
});

describe("changing the plan from a date", () => {
  test("earlier days keep the old exercise, later days get the new one", () => {
    const c = [change(swap(press), "2027-02-10")];
    expect(first(c, "2027-02-09")).toBe("Back squat");
    expect(first(c, "2027-02-10")).toBe("Leg press");
    expect(first(c, "2027-04-01")).toBe("Leg press");
    expect(plan.sessions[0].items[0].name).toBe("Back squat"); // the original is never edited
  });
  test("just one day, undo, and the latest decision wins", () => {
    expect(first([change(swap(press), "2027-02-10", "2027-02-10")], "2027-02-11")).toBe("Back squat");
    const undone = change(swap(press), "2027-02-10"); undone.undoneAt = "2027-02-11T00:00:00Z";
    expect(first([undone], "2027-02-12")).toBe("Back squat");
    const c = [change(swap(press), "2027-02-10"), change(swap({ ...press, name: "Front squat" }), "2027-02-12")];
    expect([first(c, "2027-02-11"), first(c, "2027-02-12")]).toEqual(["Leg press", "Front squat"]);
  });
  test("the swapped-out exercise becomes an alternative, so swapping back works", () => {
    const item = planAt(plan, [change(swap(press), START)], START).sessions[0].items[0];
    expect(item.alts!.map((a) => a.name)).toEqual(["Back squat"]);
  });
  test("refuses changes that make no sense or aren't safe", () => {
    expect(changeProblem(plan, swap(press))).toBeNull();
    expect(changeProblem(plan, swap({ ...press, name: "Plank" }))).toMatch(/already in/);
    expect(changeProblem(plan, swap({ ...press, sets: 0 }))).toMatch(/Sets/);
    expect(changeProblem(plan, { kind: "set_phase", payload: { phase: "one", fields: { kcal: 1200 } } })).toMatch(/GP or a dietitian/);
    expect(changeProblem(plan, { kind: "remove_exercise", payload: { session: "legs-a", item: "nope" } })).toMatch(/isn't in/);
  });
  test("says what will change in plain words", () => {
    expect(describeChange(plan, swap(press))).toBe("Legs A: Back squat → Leg press, 3 × 8–12");
    expect(schemeText(plan.sessions[0].items[1])).toBe("2 × 30–60 s");
  });
});

describe("two-week blocks", () => {
  test("weeks run Monday to Sunday, with half of the plan's two-week numbers", () => {
    expect(weekOf(plan, "2027-02-20")).toEqual({ from: "2027-02-15", first: "2027-02-15", to: "2027-02-21", days: 7, target: 5, floor: 3 });
    expect(weekOf(plan, "2027-03-03")).toMatchObject({ from: "2027-03-01", to: "2027-03-07", days: 7, target: 4, floor: 2 });
    expect(weekOf(plan, "2028-01-01")).toBeNull();
    expect(weekOn(plan, "2027-02-08")).toBe(2);
  });
  test("an old rule about two-week blocks reads as a week, and the saved plan isn't touched", () => {
    const old = { ...plan, rules: ["Plan in two-week blocks. Doubling up in a day counts.", "Protein first."] };
    expect(planAt(old, [], START).rules).toEqual(["Plan a week at a time, Monday to Sunday. Doubling up in a day counts.", "Protein first."]);
    expect(old.rules[0]).toBe("Plan in two-week blocks. Doubling up in a day counts."); expect(planAt(plan, [], START)).toBe(plan);
  });
  test("a week the plan only covers part of asks for its share", () => {
    const wed = { ...plan, startsOn: "2027-02-03", phases: plan.phases.map((f, i) => (i ? f : { ...f, from: "2027-02-03" })) };
    expect(weekOf(wed, "2027-02-04")).toEqual({ from: "2027-02-01", first: "2027-02-03", to: "2027-02-07", days: 5, target: 4, floor: 2 });
    expect(quota({ perBlock: 4 }, weekOf(wed, "2027-02-04")!)).toBe(2);
  });
  test("an odd number of sessions takes turns: more one week, fewer the next", () => {
    const w = weekOf(plan, START)!;
    expect(quota({ perBlock: 3 }, w)).toBe(2);
    expect(quota({ perBlock: 3 }, w, 2)).toBe(1);
    expect(quota({ perBlock: 1 }, w, 1)).toBe(0);
    expect(quota({ perBlock: 1 }, w, 0)).toBe(1);
    expect(quota({ perBlock: 4 }, w, 2)).toBe(2);
    expect([aWeek(10), aWeek(7), oftenText(1), oftenText(3), oftenText(4), oftenText(0)]).toEqual(["5", "3 or 4", "every other week", "1 or 2 a week", "2 a week", "optional"]);
  });
});

describe("today's session", () => {
  const did = (key: string, date: string, effort: Done["effort"] = "solid"): Done => ({ key, date, effort });
  test("starts with a class on a class day", () => expect(suggest(plan, [], START)!.key).toBe("class"));
  test("never puts legs the day after a hard class", () => {
    const s = suggest(plan, [did("class", START)], "2027-02-02")!;
    expect(s.key).toBe("push");
    expect(s.reason).toMatch(/Legs can wait/);
  });
  test("over two weeks: hits every week's numbers and stops at the target", () => {
    const done: Done[] = [];
    for (let i = 0; i < 14; i++) {
      const d = addDays(START, i), s = suggest(plan, done, d)!;
      if (!s.key || s.bonus) continue;
      if (s.key === "legs-a") expect(done.some((x) => x.key === "class" && x.date === addDays(d, -1))).toBe(false);
      if (s.key === "class") expect(i % 7).toBeLessThan(4);
      done.push(did(s.key, d));
    }
    expect(done.filter((x) => x.key === "class")).toHaveLength(4);
    for (const from of [START, addDays(START, 7)]) expect(done.filter((x) => x.date >= from && x.date < addDays(from, 7))).toHaveLength(5);
  });
  test("a new week starts from nothing on Monday", () => {
    const week1 = [0, 1, 2, 3, 5].map((i) => did(["class", "push", "class", "legs-a", "swim"][Math.min(i, 4)], addDays(START, i)));
    expect(suggest(plan, week1, addDays(START, 6))).toMatchObject({ key: null, bonus: false });
    expect(suggest(plan, week1, addDays(START, 7))).toMatchObject({ key: "class", reason: expect.stringMatching(/You've done 0 of 2 this week/) });
  });
  test("past the target it's a bonus, and says so", () => {
    const five = [0, 1, 2, 3].map((i) => did(i % 2 ? "push" : "class", addDays(START, i))).concat(did("swim", addDays(START, 4)));
    expect(suggest(plan, five, addDays(START, 5))).toMatchObject({ key: "legs-a", bonus: true, reason: expect.stringMatching(/hit 5 sessions this week.*bonus/) });
  });
  test("the rest of the week is spread out, with rest days between", () => {
    const ahead = weekAhead(plan, [], START);
    expect(ahead.map((d) => d.date)).toEqual([0, 1, 2, 3, 4, 5, 6].map((i) => addDays(START, i)));
    expect(ahead.filter((d) => d.key)).toHaveLength(5);
    expect(ahead.filter((d) => d.key === "class").every((d) => d.date <= addDays(START, 3))).toBe(true);
    // Three left from Friday: every day. One left: today, then rest.
    const four = [0, 1, 2, 3].map((i) => did(["class", "push", "class", "legs-a"][i], addDays(START, i)));
    expect(weekAhead(plan, four, addDays(START, 4)).map((d) => d.key)).toEqual(["swim", null, null]);
    // Trained today: it starts from tomorrow. Everything done: rest days only.
    expect(weekAhead(plan, four, addDays(START, 3))[0].date).toBe(addDays(START, 4));
    expect(weekAhead(plan, [...four, did("swim", addDays(START, 4))], addDays(START, 5)).map((d) => d.key)).toEqual([null, null]);
  });
  test("a session you moved shows on the day you moved it to", () => {
    const ahead = weekAhead(plan, [], START, [{ id: "m", key: "legs-a", day: addDays(START, 5) }]);
    expect(ahead[5]).toEqual({ date: addDays(START, 5), key: "legs-a", moved: true });
    expect(ahead.filter((d) => d.key === "legs-a")).toHaveLength(1);
  });
});

describe("what to lift", () => {
  const bench = plan.sessions[1].items[0];
  const set = (weight: number, amount: number) => ({ weight, amount, effort: null });
  test("goes up only when every set hit the top", () => {
    expect(nextTarget(bench, [set(60, 8), set(60, 8), set(60, 8)])).toMatchObject({ up: true, sets: [{ weight: 62.5, amount: 6 }, {}, {}] });
    expect(nextTarget(bench, [set(60, 8), set(60, 8), set(60, 7)])).toMatchObject({ up: false, sets: [{ weight: 60 }, {}, { amount: 7 }] });
    expect(nextTarget(bench, [set(60, 8)]).up).toBe(false); // didn't do all the sets
    expect(nextTarget(bench, null).sets[0]).toEqual({ weight: null, amount: 6 }); // bottom of the range
  });
  test("reads back clearly", () => {
    expect(setsText([set(80, 8), set(80, 7), set(85, 5)], "kg")).toBe("80 kg × 8, 7, 85 kg × 5");
    expect(weekAverage([{ date: "2027-02-07", kg: 80 }, { date: "2027-02-01", kg: 82 }, { date: "2027-01-31", kg: 99 }], "2027-02-07")).toEqual({ avg: 81, n: 2 });
  });
});
