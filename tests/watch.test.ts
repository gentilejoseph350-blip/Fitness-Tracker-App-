/* Garmin: what our server passes on, how it copes when Garmin says no, and the rules that
   match activities to sessions and pick the weekly suggestion. */
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { GARMIN_KEY, garminActivity, garminDay, startFakeGarmin, type FakeGarmin } from "./e2e/fake-garmin.mjs";
import { startFakeCoach } from "./e2e/fake-coach.mjs";
import { examplePlan } from "./fixtures/example-plan.mjs";
import { addDays } from "../src/lib/dates";
import { numbered, planAt, pushedBack, weekOn, type PlanChange } from "../src/lib/plan";
import { advise, isMissed, roughNight, soundsSore, weekToReview, type WeekFacts } from "../src/lib/review";
import { nextTarget, stalledSince } from "../src/lib/training";
import { activityText, distanceText, fit, pair, sessionType, typeName } from "../src/lib/watch";
// @ts-expect-error the server is plain JavaScript on purpose
import * as server from "../server/garmin.js";

// ---------------- the server ----------------
describe("our Garmin server", () => {
  let garmin: FakeGarmin, env: Record<string, string>, stop: () => void;
  beforeAll(async () => {
    const g = await startFakeGarmin(0), who = await startFakeCoach(0, { id: "me", email: "a@b.c" }), port = (s: typeof g.server) => (s.address() as { port: number }).port;
    garmin = g.state;
    env = { GARMIN_API_KEY: GARMIN_KEY, GARMIN_TEST_URL: "http://127.0.0.1:" + port(g.server), VITE_SUPABASE_URL: "http://127.0.0.1:" + port(who.server), VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x" };
    stop = () => { g.server.close(); who.server.close(); };
  });
  afterAll(() => stop());
  let n = 0;
  beforeEach(() => {
    Object.assign(garmin, { tokenStatus: 200, passHours: 24, down: [], refusePass: false, asked: [], activities: [] }); garmin.days.clear();
    env.GARMIN_API_KEY = GARMIN_KEY + " ".repeat(++n % 2);   // spaces pasted by accident are fine
  });
  const ask = async (body?: unknown, more: Record<string, string> = {}, login = "Bearer eyJtest") => {
    const r: Response = await server.handle(new Request("http://x/api/garmin", { method: body ? "POST" : "GET", headers: { ...(login ? { authorization: login } : {}), "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), { ...env, ...more });
    const text = await r.text(); expect(text).not.toContain(GARMIN_KEY); expect(text).not.toContain(".signature");   // the key and the pass stay on the server
    return { status: r.status, json: JSON.parse(text) };
  };
  const week = { from: "2027-02-01", to: "2027-02-07" };

  test("only you can use it, only with a key, and only for a month at a time", async () => {
    expect((await ask(undefined, {}, "")).status).toBe(401);
    expect(await ask(undefined, { GARMIN_API_KEY: "" })).toMatchObject({ status: 503, json: { code: "not_configured" } });
    expect(await ask()).toEqual({ status: 200, json: { ready: true, keyEnds: null } });
    for (const bad of [{ from: "2027-02-01" }, { from: "2027-02-07", to: "2027-02-01" }, { from: "2027-02-01", to: "2027-03-04" }, { from: "1; drop", to: "2027-02-01" }]) expect((await ask(bad)).status).toBe(400);
    expect(garmin.asked).toEqual([]);
  });
  test("a day's figures, sleep, HRV and activities come back together, trimmed to what the app shows", async () => {
    garmin.days.set("2027-02-02", garminDay(3, { sleepHours: 7.5, rest: 52, hrv: 64, steps: 9100 }));
    garmin.activities = [garminActivity(77, "2027-02-02", "18:05", "strength_training", 55, { ownerId: 12345, startLatitude: 55.86, startLongitude: -4.25, summarizedExerciseSets: [{ category: "BENCH_PRESS", subCategory: "BARBELL_BENCH_PRESS", sets: 3, reps: 24, maxWeight: 80000 }] })];
    const { status, json } = await ask(week);
    expect(status).toBe(200); expect(json.missing).toEqual([]);
    expect(json.days).toHaveLength(1);
    expect(json.days[0]).toMatchObject({ date: "2027-02-02", data: { sleep_s: 27000, hr_rest: 52, hrv: 64, hrv_status: "balanced", hrv_from: 54, steps: 9100, hours: 24, sleep_score: expect.any(Number) } });
    expect(json.activities[0]).toMatchObject({ garminId: "77", date: "2027-02-02", data: { type: "strength_training", start: "18:05", seconds: 3300, kcal: 495, hr_avg: 128, lifts: [{ name: "Barbell bench press", sets: 3, reps: 24, kg: 80 }] } });
    expect(JSON.stringify(json)).not.toMatch(/55\.86|-4\.25|12345|owner/i);   // never where you were, or your Garmin account
  });
  test("VO2 max comes on the days the watch worked one out, from whichever sport it has", async () => {
    garmin.days.set("2027-02-02", garminDay(3, { vo2: 43.26 })); garmin.days.set("2027-02-03", garminDay(3)); garmin.days.set("2027-02-05", { vo2: 43.9 });
    const { json } = await ask(week);
    expect(json.missing).toEqual([]); expect(json.days.map((d: { date: string; data: { vo2?: number } }) => [d.date, d.data.vo2])).toEqual([["2027-02-02", 43.3], ["2027-02-03", undefined], ["2027-02-05", 43.9]]);
    expect(garmin.asked.filter((x) => x.includes("maxmet"))).toEqual(["/metrics-service/metrics/maxmet/daily/2027-02-01/2027-02-07"]);
    const v = (more: object) => server.vo2Figures(more).figures, d = { calendarDate: "2027-02-02" };
    expect(v({ generic: null, cycling: { ...d, vo2MaxValue: 47 } })).toEqual({ vo2: 47 }); expect(v({ generic: { ...d, vo2MaxPreciseValue: 0, vo2MaxValue: null } })).toEqual({}); expect(v({})).toEqual({});
    garmin.down = ["/metrics-service"]; expect((await ask(week)).json).toMatchObject({ missing: ["vo2"], days: [{ date: "2027-02-02", data: { hr_rest: expect.any(Number) } }, { date: "2027-02-03" }] });
  });
  test("a day the watch wasn't worn is left out, not saved as zeros", async () => {
    garmin.days.set("2027-02-03", { summary: garminDay(1, { worn: false }).summary });
    expect((await ask(week)).json.days).toEqual([]);
    expect(server.sleepFigures({ sleepTimeSeconds: 0 })).toEqual({}); expect(server.sleepFigures({ sleepTimeSeconds: null })).toEqual({});
  });
  test("the day's pass is kept and used again, and swapped for a new one if Garmin stops taking it", async () => {
    await ask(); const had = garmin.passes;
    await ask(week); await ask(week); await ask();
    expect(garmin.passes).toBe(had);
    // A new key gets its own pass.
    garmin.refusePass = true;
    expect(await ask(week)).toMatchObject({ status: 502, json: { code: "no_entry" } });
    expect(garmin.passes).toBeLessThanOrEqual(had + 1);   // tried once more at most, never in a loop
  });
  test("a pass that's cut short means the key itself is about to run out", async () => {
    garmin.passHours = 5;
    const { json } = await ask(undefined, { GARMIN_API_KEY: GARMIN_KEY, GARMIN_TEST_URL: env.GARMIN_TEST_URL });
    // The pass from the test before may still be good, so ask as if the server had just woken up.
    expect(json.ready).toBe(true);
    expect(server.passEnds("a." + Buffer.from(JSON.stringify({ exp: 1800000000 })).toString("base64url") + ".c")).toBe(1800000000);
    expect(server.passEnds("nonsense")).toBeNull();
  });
  test("one part failing doesn't lose the rest, and it's named", async () => {
    garmin.days.set("2027-02-02", garminDay(3)); garmin.down = ["/hrv-service"];
    const { status, json } = await ask(week);
    expect(status).toBe(200); expect(json.missing).toEqual(["hrv"]); expect(json.days[0].data.sleep_s).toBeGreaterThan(0); expect(json.days[0].data.hrv).toBeUndefined();
    garmin.down = ["-service"];
    expect(await ask(week)).toMatchObject({ status: 502, json: { code: "garmin_down" } });
  });
  test("each way Garmin says no is explained in plain words, with nothing tried again", async () => {
    const wake = (key: string) => ({ GARMIN_API_KEY: key });   // a key this server hasn't seen has no pass yet
    expect((await ask(undefined, wake("made-up"))).json).toMatchObject({ code: "bad_key", message: expect.stringMatching(/didn't accept the key/) });
    const said = async (tokenStatus: number) => { garmin.tokenStatus = tokenStatus; const before = garmin.asked.length, r = await fresh(); expect(garmin.asked.length).toBe(before); return r.json; };
    const mod = async () => (await import("../server/garmin.js?fresh=" + Math.random())) as typeof server;
    const fresh = async () => { const m = await mod(), r: Response = await m.handle(new Request("http://x/api/garmin", { headers: { authorization: "Bearer eyJtest" } }), env); return { status: r.status, json: await r.json() }; };
    expect(await said(500)).toMatchObject({ code: "refused", message: expect.stringMatching(/key is probably fine/) });
    expect(await said(429)).toMatchObject({ code: "busy", message: expect.stringMatching(/in about 30 minutes/) });
    expect(await said(503)).toMatchObject({ code: "garmin_down" });
    garmin.tokenStatus = 200; garmin.passHours = 5;
    expect((await fresh()).json.keyEnds).toMatch(/^20/);   // shorter than a day: the key is running out
  });
  test("it only ever talks to Garmin, whatever the settings say", () => {
    for (const bad of ["https://evil.example", "http://127.0.0.1.evil.example:80", "http://localhost:3000"]) expect(server.readGarminConfig({ GARMIN_TEST_URL: bad }).base).toBe("https://personal.connectapi.garmin.com");
  });
});

// ---------------- which session it was ----------------
describe("matching activities to sessions", () => {
  const push = { id: "push", type: "weights" as const, name: "Push", end: "19:05" }, cls = { id: "class", type: "class" as const, name: "Fitness class", end: "19:00" }, swim = { id: "swim", type: "swim" as const, name: "Swim", end: "18:55" };
  test("each goes to the session it suits, one each", () => {
    const got = pair([{ id: "a", type: "mixed_martial_arts", start: "18:10", seconds: 2800 }, { id: "b", type: "strength_training", start: "18:05", seconds: 3300 }, { id: "c", type: "lap_swimming", start: "18:20", seconds: 2000 }], [push, cls, swim]);
    expect(Object.fromEntries(got)).toEqual({ a: "class", b: "push", c: "swim" });
  });
  test("two the same: the nearest in time wins, and the other is left for you", () => {
    const got = pair([{ id: "early", type: "strength_training", start: "07:00", seconds: 3000 }, { id: "late", type: "strength_training", start: "18:05", seconds: 3300 }], [push]);
    expect(Object.fromEntries(got)).toEqual({ late: "push" });
  });
  test("what you chose stands, including 'none of these'", () => {
    const got = pair([{ id: "a", type: "strength_training", hand: null }, { id: "b", type: "walking", hand: "push" }], [push]);
    expect(Object.fromEntries(got)).toEqual({ b: "push" });
  });
  test("a run never lands on a rowing session, and football can stand in for a class", () => {
    expect(fit("running", { type: "cardio", name: "Row intervals" })).toBe(0); expect(fit("indoor_rowing", { type: "cardio", name: "Row intervals" })).toBe(3);
    expect(fit("soccer", { type: "class", name: "Fitness class" })).toBe(2); expect(fit("soccer", { type: "class", name: "5-a-side" })).toBe(3); expect(fit("soccer", { type: "weights", name: "Push" })).toBe(0);
    expect(fit("walking", { type: "cardio", name: "Long walk" })).toBe(3);
  });
  test("names and distances in plain words", () => {
    expect(["soccer", "lap_swimming", "treadmill_running", "some_new_thing_v2"].map(typeName)).toEqual(["Football", "Pool swim", "Treadmill run", "Some new thing"]);
    expect(["soccer", "strength_training", "lap_swimming", "running"].map(sessionType)).toEqual(["class", "weights", "swim", "cardio"]);
    expect([distanceText(5230), distanceText(600), distanceText(1200, "lap_swimming")]).toEqual(["5.23 km", "600 m", "1,200 m"]);
    expect(activityText({ type: "soccer", name: "Glasgow Football", seconds: 3720, metres: 5230, kcal: 1558, hr_avg: 141 })).toBe("62 min, 5.23 km, 1,558 kcal, heart rate 141");
  });
});

// ---------------- the weekly suggestion ----------------
describe("one suggestion a week", () => {
  const quiet: WeekFacts = { week: "2027-03-01", today: "2027-03-08", plan: true, endsOn: "2027-05-02", started: true, sessions: 6, aim: 6, floor: 4, missed: 0, kg: 81, kg2: 81.8, kg3: 82.2, goalKg: 78, food: { days: 6, kcal: 2250, protein: 155 }, targets: { kcal: 2300, protein: 160, steps: 10000 }, usesFood: true, sleep: 7.2, nights: 7, hr: 54, hrUsual: 54, hrv: 62, hrvUsual: 61, hardWeeks: 2, grind: 0.2, stuck: [], pressure: null };
  const bench = { name: "Bench press", session: "push", sessionName: "Push", item: "bench", at: "70 kg × 8", weeks: 4, min: 6, max: 8 };
  const of = (f: Partial<WeekFacts>) => advise({ ...quiet, ...f });
  test("a good week needs nothing changing, and says why it was good", () => {
    expect(of({})).toEqual({ id: "carry_on", title: "Carry on as you are", why: "Nothing needs changing: you trained as much as your plan asks, your weight is coming down at a good pace and your protein is on target.", choices: [] });
    expect(of({ stuck: [bench] }).why).toMatch(/holding 70 kg × 8 on bench press while losing weight/);   // on a cut that's a win, so it isn't "stuck"
  });
  test("your health comes before everything", () => {
    const all = { missed: 1, sessions: 0, kg: 78, kg2: 82 };
    expect(of({ ...all, pressure: { level: "very_high", text: "184/122" } }).why).toMatch(/184\/122.*111/);
    expect(of({ ...all, pressure: { level: "high", text: "141/88" } }).title).toMatch(/GP/);
  });
  test("a missed week: do it again, ease in, or leave it", () => {
    const a = of({ missed: 1, sessions: 1 });
    expect(a.id).toBe("missed"); expect(a.choices.map((c) => c.do)).toEqual([{ what: "push_back", days: 7 }, { what: "lighter_week" }, { what: "nothing" }]); expect(a.choices[0].note).toMatch(/Sun 9 May/);
    expect(of({ missed: 5, sessions: 0 }).choices[0].do).toEqual({ what: "push_back", days: 21 });   // never more than 3 weeks
    expect(of({ missed: 5, sessions: 0 }).why).toMatch(/more than 3 quiet weeks/);
    const never = of({ missed: 2, sessions: 0, started: false }); expect(never.title).toBe("Get your plan started"); expect(never.why).not.toMatch(/haven't lost/); expect(never.choices[0]).toMatchObject({ label: "Move it back 2 weeks", note: "Your plan ends on Sun 16 May instead." });
    expect([isMissed(1, 6), isMissed(2, 6), isMissed(0, 1), isMissed(0, 0)]).toEqual([true, false, false, false]);
  });
  test("losing weight too fast: eat more, up to your target first", () => {
    expect(of({ kg: 80, kg2: 82 }).choices[0].do).toEqual({ what: "targets", fields: { kcal: 2500 } });
    expect(of({ kg: 80, kg2: 82, food: { days: 6, kcal: 1700, protein: 150 } }).title).toBe("Eat up to your target");
  });
  test("poor sleep on its own is about bedtime; with other signs it's a lighter week", () => {
    expect(of({ sleep: 5.6 })).toMatchObject({ id: "sleep", title: "Get to bed earlier" });
    expect(of({ sleep: 5.6, hr: 60 })).toMatchObject({ id: "recovery", title: "Take a lighter week" });
    expect(of({ hr: 60 }).id).toBe("carry_on"); expect(of({ sleep: 5.6, nights: 2 }).id).toBe("carry_on");   // one sign, or too few nights, isn't enough
  });
  test("under your plan's minimum: pick your days", () => {
    expect(of({ sessions: 3 })).toMatchObject({ id: "short", why: expect.stringMatching(/minimum is 4 a week.*this week/) });
    expect(of({ sessions: 3, today: "2027-03-07" }).why).toMatch(/next week/);   // on the Sunday
  });
  test("many hard weeks, or a stuck lift when you're not losing weight", () => {
    expect(of({ hardWeeks: 6, grind: 0.5 }).choices[0].do.what).toBe("lighter_week");
    expect(of({ goalKg: null, stuck: [bench] }).choices[0].do).toEqual({ what: "reps", session: "push", item: "bench", min: 8, max: 10 });
    expect(of({ goalKg: null, stuck: [{ ...bench, min: 8, max: 12 }] }).choices[0].do).toMatchObject({ min: 5, max: 7 });
  });
  test("weight that won't move: food first, then a small nudge, never below a safe amount", () => {
    const flat = { kg: 81.9, kg2: 82, kg3: 82 };
    expect(of({ ...flat, food: { days: 2, kcal: 2200, protein: 150 } }).id).toBe("log_food");
    expect(of({ ...flat, food: { days: 6, kcal: 2600, protein: 150 } })).toMatchObject({ id: "over" });
    expect(of(flat).choices.map((c) => c.do)).toEqual([{ what: "targets", fields: { kcal: 2150 } }, { what: "targets", fields: { steps: 11500 } }, { what: "nothing" }]);
    const low = of({ ...flat, targets: { kcal: 1550, protein: 120, steps: 10000 }, food: { days: 6, kcal: 1500, protein: 118 } });
    expect(JSON.stringify(low.choices)).not.toMatch(/1400|kcal/);
  });
  test("low protein, and food you've stopped logging", () => {
    expect(of({ food: { days: 6, kcal: 2250, protein: 110 } }).id).toBe("protein");
    expect(of({ food: { days: 1, kcal: 2250, protein: 150 } })).toMatchObject({ id: "log_food" }); expect(of({ food: null, usesFood: false }).id).toBe("carry_on");
  });
  test("it's up from Sunday to Wednesday, and a missed week stays until the next", () => {
    expect(["2027-03-07", "2027-03-08", "2027-03-10", "2027-03-11"].map((d) => weekToReview(d, false))).toEqual(["2027-03-01", "2027-03-01", "2027-03-01", null]);
    expect(weekToReview("2027-03-12", true)).toBe("2027-03-01");
  });
  test("notes that sound like pain", () => {
    for (const yes of ["Knee was sore on the last set", "sharp pain in left shoulder", "Back hurt a bit", "tweaked my hamstring", "elbows really achy"]) expect(soundsSore(yes), yes).toBe(true);
    for (const no of ["felt strong", "no pain today", "didn't hurt this time", "back squats felt great", "Chest sore from Monday, good session"]) expect(soundsSore(no), no).toBe(false);
  });
  test("a rough night takes more than one sign, unless it was very short", () => {
    const usual = { sleep: 7.2, hr: 54, hrUsual: 54, hrv: 62, hrvUsual: 61 };
    expect(roughNight(usual)).toBeNull(); expect(roughNight({ ...usual, sleep: 5.6 })).toBeNull(); expect(roughNight({ ...usual, hr: 62 })).toBeNull();
    expect(roughNight({ ...usual, sleep: 4.7 })).toEqual({ why: "You slept 4 h 42 min.", ill: false });
    expect(roughNight({ ...usual, sleep: 5.6, hr: 64 })).toEqual({ why: "You slept 5 h 36 min and your resting heart rate is 10 above usual.", ill: true });
    expect(roughNight({ sleep: null, hr: null, hrUsual: null, hrv: null, hrvUsual: null })).toBeNull();
  });
});

// ---------------- the plan and the lifts ----------------
describe("putting a missed week right", () => {
  const START = "2027-02-01", plan = numbered(examplePlan(START)), today = "2027-02-15";
  const back = (days: number, day = today) => { const body = pushedBack(plan, day, days)!, c = { ...body, id: "c1", planId: plan.id, from: day, to: null, summary: "", source: "app", undoneAt: null, createdAt: day + "T08:00:00Z" } as PlanChange; return (d: string) => planAt(plan, [c], d); };
  test("everything from today moves back, days already gone stay, and the week number waits", () => {
    const p = back(7)(today);
    expect(p.endsOn).toBe(addDays(plan.endsOn, 7));
    expect(p.phases.map((f) => [f.name, f.from, f.to])).toEqual([["Phase one", START, "2027-02-14"], ["Phase one", today, addDays(plan.phases[0].to, 7)], ["Short week", addDays(plan.phases[1].from, 7), addDays(plan.phases[1].to, 7)], ["Phase two", addDays(plan.phases[2].from, 7), addDays(plan.phases[2].to, 7)]]);
    expect(new Set(p.phases.map((f) => f.id)).size).toBe(4);
    expect([weekOn(plan, today), weekOn(p, today), weekOn(p, addDays(today, 7))]).toEqual([3, 2, 3]);
    expect(p.phases.every((f, i) => !i || f.from === addDays(p.phases[i - 1].to, 1))).toBe(true);   // no gaps
  });
  test("a phase due to start today waits its turn", () => {
    const day = plan.phases[1].from, p = back(7, day)(day);
    expect(p.phases.find((f) => f.from <= day && day <= f.to)!.name).toBe("Phase one"); expect(p.phases.find((f) => f.name === "Short week")!.from).toBe(addDays(day, 7));
  });
  test("there's nothing to move before it starts or after it ends", () => {
    expect(pushedBack(plan, addDays(START, -1), 7)).toBeNull(); expect(pushedBack(plan, START, 7)).toBeNull(); expect(pushedBack(plan, addDays(plan.endsOn, 1), 7)).toBeNull();
  });
});
describe("stuck lifts", () => {
  const days = (...v: number[]) => v.map((value, i) => ({ date: addDays("2027-02-01", i * 7), value }));
  test("3 or more sessions over about 3 weeks without beating your best", () => {
    expect(stalledSince(days(80, 85, 85, 84, 85), "2027-03-02")).toEqual({ since: "2027-02-08", sessions: 3 });
    expect(stalledSince(days(80, 85, 85, 84), "2027-02-23")).toBeNull();
    expect(stalledSince(days(80, 85, 85, 84, 86), "2027-03-02")).toBeNull();      // it moved
    expect(stalledSince(days(80, 85, 85, 84, 85), "2027-04-20")).toBeNull();      // you've stopped doing it
    expect(stalledSince([], "2027-03-02")).toBeNull();
  });
  test("a new rep range works out a weight that suits it", () => {
    const bench = { ...examplePlan("2027-02-01").sessions[1].items[0], min: 8, max: 10 }, last = [70, 70, 70].map((weight) => ({ weight, amount: 7, effort: null }));
    const t = nextTarget(bench, last, 1, { min: 5, max: 7 });
    expect(t.message).toMatch(/New rep range, so start at \d/); expect(t.sets[0].weight!).toBeLessThan(70); expect(t.sets[0].weight!).toBeGreaterThan(55); expect(t.sets[0].amount).toBe(8);
    expect(nextTarget(bench, last, 1, { min: 8, max: 10 }).message).toBe("");
  });
});
