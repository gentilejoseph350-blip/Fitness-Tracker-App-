/* Progress: where each figure started and where it is now, the line to your goal, and what's coming
   up in the plan. The sums one at a time, then all of it against made-up data. */
import { afterAll, describe, expect, test, vi } from "vitest";
vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database);
import { settled, start } from "./fixtures/start";
import { examplePlan } from "./fixtures/example-plan.mjs";
import { buildContext } from "../src/coach/context";
import { metric, METRICS, scanTrend, startDay, trendFor } from "../src/data/figures";
import * as Garmin from "../src/data/garmin";
import { journey, weightLine } from "../src/data/goal";
import * as Store from "../src/data/store";
import { addDays } from "../src/lib/dates";
import { comingUp, journeyOf, pathOf } from "../src/lib/goal";
import { movedText, trendOf, way } from "../src/lib/trend";

vi.useFakeTimers({ toFake: ["Date"] }); afterAll(() => { vi.useRealTimers(); });
const DAY = "2027-03-01", THURSDAY = "2027-03-25";
const each = (values: (number | null)[], from = DAY) => values.flatMap((value, i) => (value == null ? [] : [{ date: addDays(from, i), value }]));

describe("from your first week to now", () => {
  test("the average of each week, once they're two weeks apart", () => {
    const t = trendOf(each([60, 62, 61, 60, 62, 61, 61, 60, 60, 59, 58, 58, 57, 57, 56, 55, 57, 56, 56, 55, 57]))!;
    expect(t.was).toBeCloseTo(61, 5); expect(t.now).toBeCloseTo(56, 5); expect(t.by).toBeCloseTo(-5, 5); expect(t).toMatchObject({ on: addDays(DAY, 20), from: DAY });
  });
  test("too soon, or too few days to go on, and it doesn't guess", () => {
    expect(trendOf([])).toBeNull(); expect(trendOf(each([60, 61, 62, 60, 58, 57, 56, 55]))).toMatchObject({ was: null, by: null, now: expect.closeTo(58.43, 2) });
    expect(trendOf(each([60, 61, ...Array(18).fill(null), 55, 55, 55]))!.by).toBeNull();   // two days at the start
    expect(trendOf(each([60, 61, 60, ...Array(18).fill(null), 55]))!.by).toBeNull();   // one at the end
  });
  test("something measured now and then is the latest against the first", () => {
    expect(trendOf(each([41.2, null, null, null, null, null, null, null, 42, 42.6]), true)).toMatchObject({ now: 42.6, was: 41.2, by: expect.closeTo(1.4, 5) });
    expect(trendOf(each([41.2]), true)).toMatchObject({ now: 41.2, by: null }); expect(trendOf(each([41.2, 41.8]), true)!.by).toBeNull();
  });
  test("a wobble is steady, whichever way it goes", () => {
    const n = (v: number) => String(Math.round(v));
    expect([movedText(-0.6, 1, n), movedText(0.9, 1, n), movedText(-3.2, 1, n), movedText(2, 1, n)]).toEqual(["Steady", "Steady", "Down 3", "Up 2"]); expect([way(null, 1), way(-2, 1), way(2, 1)]).toEqual([0, -1, 1]);
    expect(movedText(0.5, 0.25, metric("sleep").by)).toBe("Up 30 min");
  });
});

describe("the line to your goal", () => {
  const w = (from: number, aWeek: number, weeks: number, today: string) => Array.from({ length: weeks * 7 }, (_, i) => ({ date: addDays(today, -i), kg: from + (aWeek * (weeks * 7 - 1 - i)) / 7 }));
  const at = (goal: number | null, kilos: ReturnType<typeof w>, from: string, to: string, today: string) => pathOf([...kilos].reverse().map((x) => ({ date: x.date, value: x.kg })), journeyOf(kilos, goal, to, today), from, to);
  test("it runs from the first day to today, then on at the same pace, and stays in the box", () => {
    const p = at(90, w(100, -0.5, 8, "2027-03-25"), "2027-01-29", "2027-05-30", "2027-03-25"), last = p.line[p.line.length - 1];
    expect(p.line[0][0]).toBeLessThan(1); expect(last[0]).toBeCloseTo(p.x("2027-03-25"), 5); expect(last[1]).toBeGreaterThan(p.line[0][1]);   // lower on the screen
    expect(p.ahead![0]).toBeGreaterThan(99); expect(p.ahead![1]).toBeGreaterThan(last[1]); expect(p.ahead![1]).toBeLessThan(p.goal!);
    for (const [x, y] of [...p.line, p.ahead!]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(100); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(100); }
  });
  test("getting there early stops the line at the goal", () => {
    const p = at(94, w(100, -0.5, 8, "2027-03-25"), "2027-01-29", "2027-05-30", "2027-03-25"); expect(p.ahead![0]).toBeLessThan(90); expect(p.ahead![1]).toBe(p.goal);
  });
  test("one weigh-in, or a week that barely moves, isn't drawn as a cliff", () => {
    const one = at(null, [{ date: DAY, kg: 100 }], DAY, "2027-05-30", DAY); expect(one).toMatchObject({ line: [[expect.any(Number), 50]], ahead: null, goal: null });
    const p = at(null, [{ date: addDays(DAY, 1), kg: 99.7 }, { date: DAY, kg: 100 }], DAY, "2027-05-30", addDays(DAY, 1)); expect(Math.abs(p.line[1][1] - p.line[0][1])).toBeLessThan(10);
  });
  test("weigh-ins from the week before join on at the edge", () => {
    const p = at(90, w(100, -0.5, 3, "2027-03-25"), "2027-03-18", "2027-05-30", "2027-03-25"); expect(p.line).toHaveLength(9); expect(p.line[0][0]).toBe(0);
  });
  test("what's coming up in the plan, soonest first", () => {
    const plan = examplePlan("2027-01-25"), next = comingUp(plan, plan.startsOn);
    expect(next.map((x) => x.what).sort()).toEqual(["measure", "phase"]); expect(next[0].date <= next[1].date).toBe(true); expect(next.every((x) => x.date > plan.startsOn)).toBe(true);
    const last = plan.phases[plan.phases.length - 1]; expect(comingUp({ ...plan, checkins: [] }, last.from)).toEqual([{ date: plan.endsOn, what: "end", text: "Your plan ends" }]); expect(comingUp(plan, plan.endsOn)).toEqual([]);
  });
});

describe("your own figures", () => {
  test("each figure from the watch has a trend, and VO2 max is the latest one", async () => {
    await start(THURSDAY); const plan = Store.planOn(THURSDAY)!; expect(startDay()).toBe(plan.startsOn);
    for (const m of METRICS) expect(trendFor(m), m.id).toMatchObject({ by: expect.any(Number) });
    const t = trendFor(metric("vo2"))!; expect(t).toMatchObject({ on: addDays(THURSDAY, -2), now: 44.2 }); expect(t.by).toBeGreaterThan(1.5); expect(t.points.length).toBeGreaterThan(6);
    expect(trendFor(metric("steps"))!.on).toBe(addDays(THURSDAY, -1));   // today isn't finished
    expect(buildContext()).toMatch(/Since they started, on 2027-01-25: .*VO2 max 44\.2 on 2027-03-23 and 42\.\d on 2027-01-\d\d/);
  });
  test("an activity's VO2 max fills in for a day that has none of its own", async () => {
    await start(THURSDAY, {}, (d) => { for (const x of d.days.values()) delete (x as { vo2?: number }).vo2; const a = d.activities.filter((x) => String(x.startTimeLocal).startsWith("2027-03-2")); a[0].vO2MaxValue = 41; });
    const got = Store.rows("activities").filter((a) => Garmin.figures(a).vo2max); expect(got).toHaveLength(1); expect(Garmin.vo2On(got[0].date)).toBe(41); expect(trendFor(metric("vo2"))).toMatchObject({ now: 41, by: null });
  });
  test("nothing from before the day you started fresh is counted", async () => {
    await start(THURSDAY); const day = addDays(THURSDAY, -9); Store.setPrefs({ startedOn: day }); await settled();
    expect(startDay()).toBe(day); for (const m of METRICS) { const t = trendFor(m); if (t) { expect(t.from >= day, m.id).toBe(true); expect(t.by, m.id).toBeNull(); } }
    expect(journey().start!.date >= day).toBe(true); expect(weightLine(journey()).every((p) => p.date >= day)).toBe(true);
    expect(scanTrend("body_fat_pct")).toMatchObject({ now: 17.9, by: null });
  });
  test("a body scan from the week before you started is where it starts", async () => {
    const scan = (date: string, pct: number) => ({ id: crypto.randomUUID(), user_id: "me", kind: "body_scan", measured_on: date, result: { body_fat_pct: pct }, note: "", created_at: date + "T09:00:00Z" });
    await start(THURSDAY, {}, (d) => { d.rows.check_ins.push(scan("2027-01-22", 20.4), scan("2027-01-04", 22)); });
    const t = scanTrend("body_fat_pct")!; expect(t).toMatchObject({ now: 17.9, was: 20.4, from: "2027-01-22" }); expect(t.by).toBeCloseTo(-2.5, 5); expect(scanTrend("nonsense")).toBeNull();
  });
});
