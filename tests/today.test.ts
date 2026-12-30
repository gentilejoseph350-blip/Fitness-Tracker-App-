/* The coach's call, the exercise list behind the muscle map and swaps, and the widgets on Insights:
   which are on, in what order, and where one lands when it's dragged. */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { examplePlan } from "./fixtures/example-plan.mjs";
vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database);
import { db } from "./fixtures/memory-db";
import * as Store from "../src/data/store";
import { HOME, homeIds, homeParts, putInOrder, setHome, showWidget, usualHome } from "../src/data/home";
import { callFor, weekLine, type CallFacts } from "../src/lib/call";
import { addDays, mondayOf, todayDate } from "../src/lib/dates";
import { countSets, insteadOf, KNOWN, known, levelOf, standIns } from "../src/lib/exercises";
import { BACK, FRONT } from "../src/lib/figure";
import { alone, dropAt, layOut, type Box } from "../src/lib/grid";
import type { PlanItem } from "../src/lib/plan";

/** A normal day: slept fine, trained yesterday, legs due. */
const normal: CallFacts = {
  next: { name: "Legs", bonus: false }, nothing: null, done: [], week: { done: 2, target: 4 },
  sleep: 7.5, sleepUsual: 7.4, hr: 55, hrUsual: 55, hrv: 60, hrvUsual: 58, row: 1, hard: 1, sore: null, pressure: false, said: null,
};
const call = (more: Partial<CallFacts>) => callFor({ ...normal, ...more });

describe("the coach's call", () => {
  test("a normal day: train, and it says what it went by", () => {
    expect(call({})).toEqual({ word: "train", care: null, offer: false, why: "You slept 7 h 30 min and your resting heart rate is normal for you. You've done 2 of 4 this week." });
  });
  test("one bad night isn't a reason to skip training, two signs or a terrible night are a reason to go easier", () => {
    expect(call({ sleep: 5.6 })).toMatchObject({ word: "train", why: expect.stringMatching(/^You slept 5 h 36 min, but nothing else says to hold back/) });
    expect(call({ sleep: 5.6, hr: 63 })).toMatchObject({ word: "easy", offer: true, why: expect.stringMatching(/resting heart rate is 8 above your usual.*lighter session/) });
    expect(call({ sleep: 4.5 }).word).toBe("easy");
    expect(call({ sleep: 4.5, next: null }).word).toBe("rest");
  });
  test("hard days in a row plus poor sleep: suggests rest, and you can say no", () => {
    const c = call({ hard: 4, sleep: 5.5 });
    expect(c).toMatchObject({ word: "rest", offer: true }); expect(c.why).toMatch(/^You've trained hard 4 days in a row and you slept 5 h 30 min\. .*might/);
    expect(call({ hard: 4, sleep: 5.5, said: "fine" }).word).toBe("train");
    expect(call({ said: "rest" })).toMatchObject({ word: "rest" });
    expect(call({ hard: 4 }).word).toBe("train"); expect(call({ hard: 5 }).word).toBe("easy"); expect(call({ row: 6 }).word).toBe("rest");
  });
  test("illness, pain and very high blood pressure go to a professional", () => {
    expect(call({ hr: 67, sleep: 5 })).toMatchObject({ word: "rest", care: "gp", why: expect.stringMatching(/feel ill.*pharmacist or your GP/) });
    expect(call({ sore: { title: "Legs", when: "yesterday" } })).toMatchObject({ word: "easy", care: "physio", why: expect.stringMatching(/something hurt after Legs yesterday.*physio or GP/) });
    expect(call({ pressure: true, done: ["Legs"], said: "fine" })).toMatchObject({ word: "rest", care: "gp", offer: false, why: expect.stringMatching(/GP before you train, or 111/) });
  });
  test("done, nothing due, and target hit", () => {
    expect(call({ done: ["Legs"] })).toMatchObject({ word: "done", why: expect.stringMatching(/^Legs is done\./) });
    expect(call({ done: ["Legs"], week: { done: 4, target: 4 } }).why).toMatch(/week's target hit too/);
    expect(call({ next: null, week: { done: 4, target: 4 } })).toMatchObject({ word: "rest", why: expect.stringMatching(/You've done your 4 for the week/) });
    expect(call({ next: { name: "Swim", bonus: true }, week: { done: 4, target: 4 } }).word).toBe("rest");
  });
  test("missing data is said plainly, never filled in", () => {
    expect(call({ sleep: null, hr: null, hrv: null }).why).toMatch(/^There's no sleep or heart rate for last night, so this goes by your training\./);
    expect(call({ sleep: null }).why).toMatch(/There's no sleep for last night\./);
    expect(call({ sleepUsual: null, hrUsual: null, hrvUsual: null, sleep: null, hr: 80 }).why).toMatch(/isn't enough yet to know what's usual/);
  });
  test("the week's line is never a telling-off", () => {
    const w = { target: 5, floor: 4 };
    expect([[5, 3], [3, 2], [1, 3], [1, 1], [4, 0], [2, 0]].map(([done, days]) => weekLine(done, w, days))).toEqual([
      "Target hit. Anything more is a bonus.", "2 to go, with 2 days left.", "Aim for your minimum of 4: 3 more, with 3 days left.", "Even one more counts, with 1 day left.", "Past your minimum of 4. A new week starts tomorrow.", "A new week starts tomorrow."]);
  });
});

describe("exercises the app knows", () => {
  const item = (name: string, more: Partial<PlanItem> = {}): PlanItem => ({ id: "x", name, sets: 3, min: 8, max: 12, unit: "reps", load: "kg", inc: 2.5, ...more });
  test("names are found however they're written", () => {
    expect(["Lat pulldown", "lat pull-down (wide grip)", "BB bench press", "Romanian deadlift", "RDL", "Leg press calf raise", "Pull-ups", "Seated cable row"].map((n) => known(n)?.main[0])).toEqual(["lats", "lats", "chest", "hamstrings", "hamstrings", "calves", "lats", "upper_back"]);
    expect(known("Underwater basket weaving")).toBeNull();
    expect(KNOWN.every((k) => k.main.length && known(k.name) === k)).toBe(true);
  });
  test("sets are shared out: main muscles in full, helpers by half, and unknown ones are counted, not guessed", () => {
    const m = countSets([{ name: "Bench press", sets: 4 }, { name: "Lat pulldown", sets: 3 }, { name: "Mystery machine", sets: 2 }]);
    expect(m.sets.chest).toBe(4); expect(m.sets.triceps).toBe(2); expect(m.sets.lats).toBe(3); expect(m.unknown).toEqual(["Mystery machine"]);
    expect([0, 0.5, 4, 8, 12, 30].map(levelOf)).toEqual([0, 1, 2, 3, 4, 4]);
  });
  test("every muscle on the map has somewhere to be drawn", () => {
    const drawn = new Set([...Object.keys(FRONT), ...Object.keys(BACK)]);
    for (const k of KNOWN) for (const m of [...k.main, ...k.also]) expect(drawn, m).toContain(m);
  });
  test("a busy lat pulldown: your own swaps first, then ones that work the same muscles", () => {
    const pulldown = item("Lat pulldown", { alts: [{ name: "Assisted pull-up", sets: 3, min: 6, max: 10, unit: "reps", load: "none", inc: 0 }] }), xs = standIns(pulldown);
    expect(xs[0]).toMatchObject({ name: "Assisted pull-up", yours: true }); expect(xs.length).toBeGreaterThan(2);
    for (const x of xs.slice(1)) expect([...known(x.name)!.main, ...known(x.name)!.also].some((m) => m === "lats" || m === "upper_back"), x.name).toBe(true);
    expect(standIns(pulldown, xs.map((x) => x.name)).some((x) => xs.some((y) => y.name === x.name))).toBe(false);
    expect(insteadOf(pulldown, "Assisted pull-up")).toMatchObject({ name: "Assisted pull-up", sets: 3 });
    expect(insteadOf(pulldown, "Dumbbell row")).toMatchObject({ name: "Dumbbell row", sets: 3, min: 8, max: 12, load: "per_hand" });
    expect(standIns(item("Mystery machine"))).toEqual([]);
  });
});

describe("the widgets on Insights", () => {
  const today = todayDate(), start = addDays(mondayOf(today), -7), plan = examplePlan(start);
  const open = async (prefs: Record<string, unknown>) => {
    db.tables = { plans: [{ id: plan.id, name: plan.name, starts_on: start, ends_on: plan.endsOn, doc: plan, activated_at: start + "T08:00:00Z" }], user_settings: [{ user_id: "me", coach_notes: "", prefs }] };
    await Store.load({ id: "me" });
  };
  const shown = () => homeParts().filter((p) => p.shown).map((p) => p.id);
  const USUAL = ["call", "session", "week", "insight", "sleep", "recovery", "weight", "goal", "food", "steps", "cards", "wins", "muscles", "review", "checkin"];
  beforeEach(() => open({}));
  test("starts with the coach's call, and the extra ones wait in the list", () => {
    expect(shown()).toEqual(USUAL); expect(usualHome().filter((p) => p.shown).map((p) => p.id)).toEqual(USUAL);
    expect(homeParts().filter((p) => !p.shown).map((p) => p.id)).toEqual(["hr", "hrv", "stress", "battery", "vo2", "water"]);
  });
  test("a layout from before the widgets carries over: your order, what you'd hidden, and nothing shown twice", async () => {
    await open({ home: { v: 2, order: ["call", "session", "week", "muscles", "glance", "cards", "wins", "why", "review", "checkin", "targets", "recovery", "weight"], hidden: ["week", "targets", "recovery"], tiles: ["steps", "food"] } });
    expect(shown()).toEqual(["call", "session", "muscles", "sleep", "recovery", "weight", "goal", "steps", "cards", "wins", "insight", "review", "checkin"]);
    await open({ home: { v: 2, order: ["call", "session", "week", "glance", "muscles", "cards", "wins", "why", "review", "checkin", "targets", "recovery", "weight"], hidden: ["glance", "why", "targets", "recovery", "weight"], tiles: [] } });
    expect(shown()).toEqual(["call", "session", "week", "goal", "steps", "muscles", "cards", "wins", "insight", "review", "checkin"]);
    await open({ home: { order: ["weight", "block", "session"], hidden: ["review", "block"] } });
    expect(shown()).toEqual(USUAL.filter((x) => x !== "review"));
  });
  test("a new order, one taken off and one put on are all kept", async () => {
    const at = (ids: string[]) => { putInOrder(ids); return shown(); }, moved = ["food", ...USUAL.filter((x) => x !== "food")];
    expect(at(moved)).toEqual(moved);
    showWidget("steps", false); expect(shown()).toEqual(moved.filter((x) => x !== "steps"));
    showWidget("stress", true); expect(shown()).toEqual([...moved.filter((x) => x !== "steps"), "stress"]);
    // Dragging only knows about the ones on the screen. The rest stay where they were in the list.
    const now = [...shown()].reverse(); expect(at(now)).toEqual(now); expect(homeParts().map((p) => p.id).sort()).toEqual(HOME.map((h) => h.id as string).sort());
    const kept = Store.prefs().home; await open({ home: kept }); expect(shown()).toEqual(now); expect(kept.v).toBe(3);
  });
  test("one added in a later version turns up in its usual place, and stays off if it comes that way", async () => {
    await open({ home: { v: 3, order: ["weight", "call", "session"], hidden: ["session"], tiles: [] } });
    expect(shown().slice(0, 3)).toEqual(["weight", "goal", "food"]); expect(shown()).toContain("sleep"); expect(shown()).not.toContain("session"); expect(shown()).not.toContain("hr");
  });
  test("names from old chats still mean something", () => {
    expect(homeIds(["call", "glance", "why", "weight", "nonsense"])).toEqual(["call", "sleep", "recovery", "weight", "food", "insight", "nonsense"]);
    setHome(homeParts().map((p) => ({ id: p.id, shown: p.id !== "call" }))); expect(shown()[0]).toBe("session");
  });
});

describe("dragging a widget", () => {
  const box = (id: string, wide = false, h = 160): Box => ({ id, wide, h }), W = 360, GAP = 12;
  const list = [box("call", true, 200), box("sleep"), box("heart"), box("weight"), box("goal", false, 190), box("week", true, 300), box("food")];
  const middle = (xs: Box[], id: string) => { const p = layOut(xs, W, GAP).get(id)!; return { x: p.x + p.w / 2, y: p.y + p.h / 2 }; }, ids = (xs: Box[]) => xs.map((x) => x.id);
  test("two small ones share a row, and one left over stretches across", () => {
    const at = layOut(list, W, GAP);
    expect(at.get("sleep")).toEqual({ x: 0, y: 212, w: 174, h: 160 }); expect(at.get("heart")).toEqual({ x: 186, y: 212, w: 174, h: 160 });
    expect([at.get("weight")!.h, at.get("goal")!.h]).toEqual([190, 190]); expect(at.get("food")).toEqual({ x: 0, y: 898, w: 360, h: 160 });
    expect([...alone(list)]).toEqual(["food"]);
  });
  test("it goes where it's held, and stays put when it's held where it already is", () => {
    for (const b of list) expect(dropAt(list, b.id, middle(list, b.id), W, GAP), b.id).toEqual(ids(list));
    expect(dropAt(list, "food", middle(list, "sleep"), W, GAP)).toEqual(["call", "food", "sleep", "heart", "weight", "goal", "week"]);
    expect(dropAt(list, "sleep", middle(list, "goal"), W, GAP)).toEqual(["call", "heart", "weight", "goal", "sleep", "week", "food"]);
    expect(dropAt(list, "week", { x: 180, y: 0 }, W, GAP)[0]).toBe("week"); expect(dropAt(list, "call", { x: 180, y: 9999 }, W, GAP).at(-1)).toBe("call");
    expect(dropAt(list, "nothing", { x: 0, y: 0 }, W, GAP)).toEqual(ids(list));
  });
  test("held still, it never flickers between two places", () => {
    for (const b of list) for (let y = 0; y < 1100; y += 37) for (const x of [87, 180, 273]) {
      const once = dropAt(list, b.id, { x, y }, W, GAP), again = dropAt(once.map((id) => list.find((z) => z.id === id)!), b.id, { x, y }, W, GAP);
      expect(again, b.id + " at " + x + "," + y).toEqual(once);
    }
  });
});
