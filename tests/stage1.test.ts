/* Goals, check-ins, moved sessions, progress sums and the waiting queue. */
import { describe, expect, it, test } from "vitest";
import { examplePlan } from "./fixtures/example-plan.mjs";
import { changeProblem, describeChange, goalWeight, numbered, planAt, type ChangeBody, type PlanChange } from "../src/lib/plan";
import { bestBy, isMainLift, oneRepMax, suggest } from "../src/lib/training";
import { pressureAverage, pressureLevel, readResult, readTime, resultText, timeText, whatFor, type CheckResult } from "../src/lib/checkins";
import { SaveQueue } from "../src/data/saveQueue";

const START = "2027-02-01"; // a Monday
const plan = numbered(examplePlan(START));
let n = 0;
const change = (body: ChangeBody, from: string, to: string | null = null) =>
  ({ ...body, id: "c" + ++n, planId: plan.id, from, to, summary: "", source: "app", undoneAt: null, createdAt: "2027-02-01T00:00:0" + n + "Z" }) as PlanChange;

describe("editing the goal and check-ins", () => {
  test("a goal applies from its date and can carry a goal weight", () => {
    const c = [change({ kind: "set_goal", payload: { goal: "Reach 93 kg", kg: 93 } }, "2027-02-10")];
    expect(planAt(plan, c, "2027-02-09").goal).toBe("Get stronger.");
    expect(planAt(plan, c, "2027-02-10").goal).toBe("Reach 93 kg");
    expect(goalWeight(planAt(plan, c, "2027-02-10"))).toBe(93);
    expect(changeProblem(plan, { kind: "set_goal", payload: { goal: " ", kg: null } })).toMatch(/Write your goal/);
    expect(changeProblem(plan, { kind: "set_goal", payload: { goal: "x", kg: 9 } })).toMatch(/40 to 250/);
  });
  test("the goal weight is read from the goal's own words until you set one", () => {
    expect(goalWeight({ ...plan, goal: "Get to 92–93 kg by June" })).toBe(93);
    expect(goalWeight({ ...plan, goal: "Bench 100 for reps" })).toBeNull();
    expect(goalWeight({ ...plan, goal: "Get to 93 kg", goalKg: null })).toBeNull(); // you cleared it
  });
  test("check-ins can be moved, added and removed, and stay in date order", () => {
    const [a, b] = plan.checkins;
    const moved = planAt(plan, [change({ kind: "set_checkin", payload: { id: a.id!, date: "2027-03-20", items: ["Row"] } }, START)], START);
    expect(moved.checkins.map((c) => c.date)).toEqual([b.date, "2027-03-20"]);
    const added = planAt(plan, [change({ kind: "set_checkin", payload: { id: "c-new", date: "2027-02-05", items: ["Row"] } }, START)], START);
    expect(added.checkins).toHaveLength(3); expect(added.checkins[0].id).toBe("c-new");
    expect(planAt(plan, [change({ kind: "remove_checkin", payload: { id: a.id! } }, START)], START).checkins).toEqual([b]);
    expect(changeProblem(plan, { kind: "set_checkin", payload: { id: "x", date: b.date, items: ["Row"] } })).toMatch(/already/);
    expect(changeProblem(plan, { kind: "set_checkin", payload: { id: "x", date: "2030-01-01", items: ["Row"] } })).toMatch(/inside your plan/);
    expect(describeChange(plan, { kind: "set_checkin", payload: { id: a.id!, date: "2027-02-16", items: ["Row"] } })).toBe("Check-in moved from Mon 15 Feb to Tue 16 Feb: Row");
  });
});

describe("moving a session to another day", () => {
  const moves = [{ id: "m", key: "legs-a", day: "2027-02-04" }];
  test("it's left out until then, comes first on the day, and nothing else changes", () => {
    const twoDone = [{ key: "legs-a", date: "2027-02-01", effort: null }];
    const before = suggest(plan, twoDone, "2027-02-03", moves)!;
    expect(before.key).not.toBe("legs-a");
    const onTheDay = suggest(plan, twoDone, "2027-02-04", moves)!;
    expect(onTheDay.key).toBe("legs-a"); expect(onTheDay.reason).toMatch(/You moved this one to today/);
    expect(suggest(plan, [...twoDone, { key: "legs-a", date: "2027-02-04", effort: null }], "2027-02-04", moves)!.key).not.toBe("legs-a");
  });
  test("a class can only go on a day it runs", () => {
    expect(changeProblem(plan, { kind: "move_session", payload: { session: "class", day: "2027-02-06" } })).toMatch(/doesn't run/);
    expect(changeProblem(plan, { kind: "move_session", payload: { session: "class", day: "2027-02-04" } })).toBeNull();
    expect(planAt(plan, [change({ kind: "move_session", payload: { session: "class", day: "2027-02-04" } }, START, "2027-02-04")], START).sessions).toEqual(plan.sessions);
  });
});

describe("progress", () => {
  const s = (weight: number | null, amount: number | null) => ({ weight, amount, effort: null });
  test("estimated one-rep max", () => {
    expect(oneRepMax(s(100, 1))).toBe(100);
    expect(oneRepMax(s(90, 10))).toBeCloseTo(120);
    expect(oneRepMax(s(60, 20))).toBeNull();               // too many reps to mean anything
    expect(oneRepMax(s(0, 5), 90)).toBeCloseTo(15);        // pull-ups: your own weight counts, then comes off
  });
  test("best set by weight, by reps and by estimated max can be different sets", () => {
    const sets = [s(100, 3), s(90, 8), s(60, 12)];
    expect(bestBy("weight", sets)!.value).toBe(100);
    expect(bestBy("amount", sets)!.value).toBe(12);
    expect(bestBy("e1rm", sets)!.set.weight).toBe(90);
    expect(bestBy("weight", [s(null, 10)])).toBeNull();
  });
  test("main lifts get the longer rest", () => {
    const [squat, plank] = plan.sessions[0].items, raise = plan.sessions[1].items[2];
    expect([squat, plank, raise].map(isMainLift)).toEqual([true, false, false]);
  });
});

describe("check-in results", () => {
  test("times, and refusing to guess", () => {
    expect(readTime("7:42")).toBe(462); expect(readTime("7:42.5")).toBe(462.5); expect(readTime("1:02:03")).toBe(3723);
    expect(readTime("7")).toBeNull(); expect(readTime("7:75")).toBeNull();
    expect([462, 462.5, 3723, 59.96].map(timeText)).toEqual(["7:42", "7:42.5", "1:02:03", "1:00"]);
  });
  test("values are checked, never changed", () => {
    expect(readResult("row", { metres: "2000", seconds: "7:42" })).toEqual({ result: { metres: 2000, seconds: 462 } });
    expect(readResult("row", { metres: "2000", seconds: "" })).toEqual({ problem: "Fill in the time." });
    expect(readResult("body_scan", {})).toEqual({ problem: "Fill in at least one figure." });
    expect(readResult("body_scan", { body_fat_pct: "18,4" })).toEqual({ result: { body_fat_pct: 18.4 } });
    expect(readResult("blood_pressure", { systolic: "80", diastolic: "120" })).toEqual({ problem: "The top number should be bigger than the bottom one." });
    expect(readResult("blood_pressure", { systolic: "1240", diastolic: "80" })).toHaveProperty("problem");
    expect(resultText({ kind: "row", result: { metres: 2000, seconds: 462 } })).toBe("2,000 m in 7:42, 1:55.5 per 500 m");
    expect(resultText({ kind: "body_scan", result: { weight_kg: 101.2, body_fat_pct: 18.4 } })).toBe("Weight 101.2 kg, body fat 18.4%");
  });
  test("blood pressure limits for home readings", () => {
    expect([[134, 84], [135, 70], [120, 85], [179, 119], [180, 80], [150, 120], [89, 65], [100, 59]].map(([a, b]) => pressureLevel(a, b)))
      .toEqual(["ok", "high", "high", "high", "very_high", "very_high", "low", "low"]);
  });
  test("weekly average needs at least 4 readings from the last 7 days", () => {
    const r = (date: string, systolic: number): CheckResult => ({ id: date + systolic, kind: "blood_pressure", date, result: { systolic, diastolic: 80 }, note: "", createdAt: "" });
    const three = [r("2027-02-08", 130), r("2027-02-09", 140), r("2027-02-10", 150)];
    expect(pressureAverage([...three, r("2027-02-01", 200)], "2027-02-10")).toBeNull();
    expect(pressureAverage([...three, r("2027-02-04", 120)], "2027-02-10")).toEqual({ systolic: 135, diastolic: 80, n: 4 });
  });
  test("knows what each line of a check-in is asking for", () => {
    expect(["InBody at 7am", "2 km row", "Swim test", "Blood pressure", "Lift benchmarks", "Photos"].map(whatFor))
      .toEqual(["body_scan", "row", "swim_test", "blood_pressure", "lifts", "photos"]);
  });
});

describe("no signal", () => {
  const settle = () => new Promise((r) => setTimeout(r, 10));
  it("waits, in order, and sends each thing once when signal returns", async () => {
    let online = false; const sent: string[] = [], released: string[] = [];
    const q = new SaveQueue(undefined, String, (e) => e === "no signal");
    q.onSaved = (k) => { released.push(k); };
    for (const k of ["workout", "set1", "set2"]) q.save(k, k, async () => { if (!online) throw "no signal"; sent.push(k); });
    await settle();
    expect(q.overall()).toBe("waiting"); expect(q.waiting()).toHaveLength(3); expect(q.failed()).toHaveLength(0); expect(q.busy()).toBe(false);
    q.resume(); await settle();
    expect(q.waiting()).toHaveLength(3); expect(released).toEqual([]);
    online = true; q.resume(); q.resume(); await settle();
    expect(sent).toEqual(["workout", "set1", "set2"]); expect(released).toEqual(sent); expect(q.overall()).toBe("saved");
  });
  it("a real refusal is a failure, not a wait, and doesn't hold up the rest", async () => {
    const q = new SaveQueue(undefined, String, (e) => e === "no signal"); const sent: string[] = [];
    q.save("bad", "Bad", async () => { throw "5.5 isn't a whole number"; }); q.save("good", "Good", async () => { sent.push("good"); });
    await settle();
    expect(q.failed().map((f) => f.key)).toEqual(["bad"]); expect(sent).toEqual(["good"]); expect(q.unsaved()).toEqual(["bad"]);
  });
  it("dropping a save forgets it, even while it's being sent", async () => {
    let finish!: () => void; const released: string[] = [];
    const q = new SaveQueue(); q.onSaved = (k) => { released.push(k); };
    q.save("a", "A", () => new Promise<void>((r) => { finish = r; })); q.save("b", "B", async () => {});
    await settle(); q.drop("a"); finish(); await settle();
    expect(q.keyState("a")).toBeUndefined(); expect(released).toEqual(["b"]);
  });
});
