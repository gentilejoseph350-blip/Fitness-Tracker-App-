/* The dashboard, the weekly check-in and Garmin links, worked out from 9 weeks of made-up data
   by the app's real code. Only the database is pretend. */
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database);
import { db } from "./fixtures/memory-db";
import { exampleData } from "./fixtures/example-data.mjs";
import * as F from "../src/data/figures";
import * as Garmin from "../src/data/garmin";
import * as Review from "../src/data/review";
import * as Store from "../src/data/store";
import { buildContext } from "../src/coach/context";
import { addDays } from "../src/lib/dates";
// @ts-expect-error the server is plain JavaScript on purpose
import * as server from "../server/garmin.js";

const THURSDAY = "2027-03-25", SUNDAY = "2027-03-28", MONDAY = "2027-03-22";
const settled = async () => { for (let i = 0; i < 200 && (Store.queue.busy() || Store.queue.unsavedCount()); i++) await new Promise((r) => setTimeout(r, 5)); expect(Store.queue.unsavedCount()).toBe(0); };
const figuresFor = (x: Record<string, Record<string, unknown>>) => ({ ...(x.summary && server.dayFigures(x.summary)), ...(x.sleep && server.sleepFigures(x.sleep)), ...(x.hrv && server.hrvFigures(x.hrv)) });
/** Sign in on that day, with that data already in the database. */
async function start(today: string, options: Parameters<typeof exampleData>[2] = {}, change?: (d: ReturnType<typeof exampleData>) => void) {
  vi.setSystemTime(new Date(today + "T14:00:00"));
  const d = exampleData("me", today, options); change?.(d);
  db.tables = { ...structuredClone(d.rows), user_settings: [{ user_id: "me", coach_notes: "", prefs: options.watch === false ? {} : { garmin: { lastSyncAt: new Date(today + "T09:00:00").toISOString(), keyEnds: null } } }],
    garmin_days: options.watch === false ? [] : [...d.days].map(([day, x], i) => ({ id: "00000000-0000-4000-8000-" + String(i).padStart(12, "0"), user_id: "me", day, data: figuresFor(x), created_at: day + "T09:00:00Z" })),
    garmin_activities: options.watch === false ? [] : d.activities.map((a, i) => { const x = server.activity(a); return { id: "11111111-0000-4000-8000-" + String(i).padStart(12, "0"), user_id: "me", garmin_id: x.garminId, day: x.date, data: x.data, workout_id: null, link_by: "", created_at: x.date + "T21:00:00Z" }; }) };
  await Store.load({ id: "me" });
  expect(Store.getLoadError()).toBeFalsy();
  return d;
}
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => { vi.useRealTimers(); });
const week = () => F.periodOf("week", THURSDAY), titles = (from: string, to: string) => F.sessionsIn(from, to).map((w) => w.title);

describe("a week, a month, the plan", () => {
  beforeEach(() => start(THURSDAY));
  test("the right days, named, never past today", () => {
    expect(week()).toMatchObject({ from: MONDAY, to: SUNDAY, upTo: THURSDAY, name: "This week", now: true });
    expect(F.stepped(week(), -1)).toMatchObject({ from: addDays(MONDAY, -7), upTo: addDays(MONDAY, -1), name: "Last week", now: false });
    expect(F.periodOf("month", THURSDAY)).toMatchObject({ from: "2027-03-01", to: "2027-03-31", upTo: THURSDAY, name: "March 2027" });
    expect(F.stepped(F.periodOf("month", "2027-03-31"), -1)).toMatchObject({ from: "2027-02-01", to: "2027-02-28" }); expect(F.stepped(F.periodOf("month", "2027-01-31"), 1).from).toBe("2027-02-01");
    expect(F.periodOf("plan", THURSDAY)).toMatchObject({ from: addDays(MONDAY, -56), upTo: THURSDAY, name: "Example plan" });
  });
  test("sessions, minutes (the watch fills in what you didn't type), and what the plan asked for", () => {
    expect(titles(MONDAY, THURSDAY)).toEqual(["Legs A", "Fitness class", "Push"]);
    expect(F.minutesIn(F.sessionsIn(MONDAY, THURSDAY))).toBe(60 + 47 + 50);   // the class came from the watch
    expect(F.aimIn(MONDAY, SUNDAY)).toBe(6); expect(F.aimIn(MONDAY, SUNDAY, "floor")).toBe(4);
    expect(F.hoursAndMinutes(157)).toBe("2 h 37 min");
  });
  test("lifts: how much stronger, personal bests and what's stuck", () => {
    const l = (name: string) => F.liftsIn(MONDAY, THURSDAY).find((x) => x.name === name)!;
    expect(l("Back squat")).toMatchObject({ record: true, date: MONDAY, best: { weight: 100, amount: 6 } }); expect(l("Back squat").change).toBeCloseTo(100 / 97.5 - 1);
    expect(l("Bench press")).toMatchObject({ record: false, change: 0 });
    // Dips count your own weight: +5 kg on 80-odd is about 6%, not infinitely more.
    const first = F.liftsIn("2027-03-01", "2027-03-07").find((x) => x.name === "Dips")!;
    expect(first.record).toBe(true); expect(first.change!).toBeGreaterThan(0.05); expect(first.change!).toBeLessThan(0.07);
    expect(F.stuckLifts(THURSDAY).map((x) => [x.item.name, x.best.weight, x.sessions, x.weeks])).toEqual([["Bench press", 70, 4, 4], ["Dips", 5, 3, 3]]);
  });
  test("weight and food are averages over days there are figures for", () => {
    const w = F.weightIn(MONDAY, THURSDAY, addDays(THURSDAY, -7))!;
    expect(w.kg).toBeGreaterThan(81); expect(w.kg).toBeLessThan(82.5); expect(w.change!).toBeLessThan(0); expect(w.change!).toBeGreaterThan(-0.8);
    const f = F.foodIn(MONDAY, THURSDAY)!;
    expect(f).toMatchObject({ days: 3, kcal: 2040, protein: 148, target: { kcal: 2300, protein: 160 } });   // today isn't over, so it doesn't count
    expect(f.both!.days).toBe(3); expect(f.both!.burned).toBeGreaterThan(2500);
    expect(F.foodIn("2030-01-01", "2030-01-07")).toBeNull();
  });
  test("a half-logged day, and a day the watch was off for hours, stay out of the averages", async () => {
    await start(THURSDAY, {}, (d) => { const t = addDays(MONDAY, 1); d.rows.food_entries = d.rows.food_entries.filter((e) => e.eaten_on !== t || e.meal === "breakfast"); d.days.get(addDays(MONDAY, 2))!.summary.wellnessChronology = { totalDurationInMillis: 9 * 3600000 }; });
    expect(F.foodIn(MONDAY, THURSDAY)).toMatchObject({ days: 2, burned: { days: 2 }, both: { days: 1 } });
  });
  test("sleep and recovery: averages, and your own usual", () => {
    const sleep = F.averageOf(F.metric("sleep"), MONDAY, THURSDAY)!, steps = F.averageOf(F.metric("steps"), MONDAY, THURSDAY)!;
    expect(sleep.n).toBe(4); expect(sleep.value).toBeGreaterThan(6); expect(steps.n).toBe(3);   // last night is over, today's steps aren't
    expect(F.usual(F.metric("hr"), THURSDAY)).toBeCloseTo(54, 0); expect(F.usual(F.metric("hr"), addDays(MONDAY, -53))).toBeNull();   // too few days to know
    expect(F.weekly(addDays(MONDAY, -56), THURSDAY, F.metric("sleep").on)).toHaveLength(9);
  });
});

describe("Garmin activities and your sessions", () => {
  beforeEach(() => start(SUNDAY));
  const on = (date: string) => Garmin.activities().filter((a) => a.date === date), today = () => on(SUNDAY)[0];
  test("matched by themselves, and football from today is offered", () => {
    expect(on(MONDAY).map((a) => Garmin.workoutFor(a)?.title)).toEqual(["Legs A"]); expect(on(addDays(MONDAY, 1)).map((a) => Garmin.workoutFor(a)?.title)).toEqual(["Fitness class"]);
    expect(Garmin.unlogged(SUNDAY).map((a) => Garmin.figures(a).type)).toEqual(["soccer"]);
    expect(Garmin.planSessionsFor(today()).map((s) => s.key)).toEqual(["class"]);
  });
  test("logged as something of its own, or as one of your plan's sessions", async () => {
    const w = Garmin.logAs(today(), null); await settled();
    expect(w).toMatchObject({ title: "Football", type: "class", completed: true, minutes: "62" }); expect(Store.isExtra(w)).toBe(true); expect(Garmin.unlogged(SUNDAY)).toEqual([]); expect(Garmin.workoutFor(today())?.id).toBe(w.id);
    expect(db.tables.garmin_activities.find((a) => a.day === SUNDAY)).toMatchObject({ workout_id: w.id, link_by: "me" });
  });
  test("left out: it isn't offered again, and fetching again doesn't undo that", async () => {
    Garmin.link(today(), null); await settled();
    expect(Garmin.unlogged(SUNDAY)).toEqual([]);
    const row = today(); await Store.putMany("activities", [{ ...row, ...Store.fresh(), data: { ...row.data, kcal: 600 }, workoutId: null, linkBy: "" }], "user_id,garmin_id", ["workout_id", "link_by"]);
    expect(today()).toMatchObject({ id: row.id, linkBy: "me" }); expect(Garmin.figures(today()).kcal).toBe(600); expect(Garmin.unlogged(SUNDAY)).toEqual([]);
  });
  test("deleting a session frees its activity", async () => {
    const w = F.sessionsIn(MONDAY, MONDAY)[0]; expect(Garmin.activitiesFor(w)).toHaveLength(1);
    Store.deleteWorkout(w); await settled();
    expect(Garmin.workoutFor(on(MONDAY)[0])).toBeUndefined();
  });
});

describe("the weekly check-in", () => {
  test("what you did, what changed and one suggestion, all from your own figures", async () => {
    await start(SUNDAY);
    expect(Review.dueReview()).toBe(MONDAY);
    const r = Review.reviewFor(MONDAY), text = [...r.did, ...r.changed].map((l) => l.name + ": " + l.text).join("\n");
    expect(text).toMatch(/^Training: 3 sessions of about 6 planned, 2 h 37 min in all\nPersonal best: back squat 100 kg × 6\nFood: 2,0\d\d kcal and 148 g of protein a day, with targets of 2,300 and 160 g\. From \d full days\nSteps: /);
    expect(text).toMatch(/Weight: 8\d\.\d kg on average, down 0\.\d kg on the week before/); expect(text).toMatch(/Body scan: muscle 36\.3 kg \(up 0\.3\), fat 14\.6 kg \(down 1\.3\), body fat 17\.9% \(down 1\.3\)/);
    expect(r.advice.id).toBe("short");   // 3 sessions, and the plan's minimum is 4
  });
  test("a missed week can be done again, and undone", async () => {
    await start(MONDAY, { missed: true });
    expect(Review.dueReview()).toBe(addDays(MONDAY, -7));
    const r = Review.reviewFor(addDays(MONDAY, -7)), ends = Store.planOn(MONDAY)!.endsOn; expect(r.did[0].text).toBe("no sessions of about 6 planned"); expect(r.advice.id).toBe("missed");
    const { said, undo } = Review.carryOut(r.week, r.advice.choices[0].do); await settled();
    expect(said).toBe("Plan moved back a week"); expect(Store.planOn(MONDAY)!.endsOn).toBe(addDays(ends, 7)); expect(Review.dueReview()).toBeNull(); expect(Review.reviewFor(r.week).chosen).toBe(said);
    undo!(); await settled(); expect(Store.planOn(MONDAY)!.endsOn).toBe(ends); expect(Review.dueReview()).toBe(r.week);
  });
  test("a new rep range for a stuck lift changes the plan from today, with a weight to start at", async () => {
    await start(SUNDAY);
    const { undo } = Review.carryOut(MONDAY, { what: "reps", session: "push", item: "bench", min: 8, max: 10 }); await settled();
    const bench = Store.planOn(SUNDAY)!.sessions.find((s) => s.key === "push")!.items[0];
    expect(bench).toMatchObject({ name: "Bench press", min: 8, max: 10, sets: 3 }); expect(Store.targetFor(bench, null, SUNDAY).message).toMatch(/New rep range/);
    expect(F.stuckLifts(SUNDAY).map((x) => x.item.name)).toEqual(["Dips"]);   // it's being dealt with
    undo!(); expect(Store.planOn(SUNDAY)!.sessions.find((s) => s.key === "push")!.items[0]).toMatchObject({ min: 6, max: 8 });
  });
  test("put away without choosing: it isn't shown again that week, and nothing in the plan changes", async () => {
    await start(SUNDAY); const before = JSON.stringify(Store.planOn(SUNDAY));
    Review.putAway(MONDAY); expect(Review.dueReview()).toBeNull(); expect(JSON.stringify(Store.planOn(SUNDAY))).toBe(before); expect(Review.reviewFor(MONDAY)).toMatchObject({ chosen: null, seen: true });
  });
  test("a sore knee you wrote about is brought up", async () => {
    await start(SUNDAY, {}, (d) => { d.rows.workouts.filter((w) => String(w.plan_session_key) === "legs-a@" + MONDAY)[0].notes = "Knee was sore on the last set"; });
    expect(Review.reviewFor(MONDAY).sore).toEqual([{ name: "Legs A", text: "You wrote “Knee was sore on the last set” on Monday", href: "#/session/" + encodeURIComponent("legs-a@" + MONDAY) }]);
  });
  test("a poor night is noticed, once, until you say you're fine", async () => {
    await start(SUNDAY, {}, (d) => { const x = d.days.get(SUNDAY)!; x.sleep.sleepTimeSeconds = 4.5 * 3600; x.summary.heartRate = { restingValue: 65 }; });
    expect(Review.poorNight()).toMatchObject({ why: expect.stringMatching(/^You slept 4 h 30 min and your resting heart rate is 1\d above usual\.$/), ill: true });
    Store.setPrefs({ fineOn: SUNDAY }); expect(Review.poorNight()).toBeNull();
  });
  test("with no watch, no food and nothing logged, it doesn't make anything up", async () => {
    await start(SUNDAY, { watch: false, food: false }, (d) => { d.rows.workouts = []; d.rows.sets = []; d.rows.bodyweight = []; d.rows.check_ins = []; });
    const r = Review.reviewFor(MONDAY);
    expect(r.did.map((l) => l.name)).toEqual(["Training"]); expect(r.changed).toEqual([]);
    db.tables.plans = []; await Store.load({ id: "me" }); expect(Review.reviewFor(MONDAY).advice.title).toBe("Nothing to go on yet"); expect(Review.dueReview()).toBeNull(); expect(Review.poorNight()).toBeNull();
    expect(F.averageOf(F.metric("sleep"), MONDAY, SUNDAY)).toBeNull(); expect(F.foodIn(MONDAY, SUNDAY)).toBeNull(); expect(F.weightIn(MONDAY, SUNDAY)).toBeNull();
  });
});

describe("what the coach is told", () => {
  test("the watch's figures against your usual, football by kind only, and the check-in", async () => {
    await start(SUNDAY);
    const c = buildContext();
    expect(c).toMatch(/## From their Garmin watch\n- 2027-03-28 \(last night, and today so far\): slept \d h.*resting heart rate \d+, HRV \d+ \(balanced\).*4,210 steps/);
    expect(c).toMatch(/Their usual, from the 4 weeks before today: Sleep 7 h.*Resting heart rate 54 bpm/); expect(c).toContain("not in their history: 2027-03-28 Football, 62 min, 5.23 km, 558 kcal"); expect(c).not.toMatch(/Glasgow/);
    expect(c).toMatch(/Legs A, 60 min, felt solid, watch: 63 min, 567 kcal, heart rate 128/); expect(c).toMatch(/Main lifts that have stopped going up: Bench press \(best 70 kg × 8, not beaten in 4 sessions/);
    expect(c).toMatch(/## Weekly check-in, 2027-03-22 to 2027-03-28\nThe app suggested: Pick your training days now/);
    expect(c.length).toBeLessThan(20000);
  });
  test("with no watch it says so", async () => { await start(SUNDAY, { watch: false }); expect(buildContext()).toContain("No watch is connected"); });
});
