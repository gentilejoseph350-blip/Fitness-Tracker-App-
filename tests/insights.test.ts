/* What Insights says: the lines about your day and week, the week's boxes, and how far along you
   are. The rules one at a time, then all of it against made-up data. */
import { afterAll, describe, expect, test, vi } from "vitest";
vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database);
import { db } from "./fixtures/memory-db";
import { start } from "./fixtures/start";
import { examplePlan } from "./fixtures/example-plan.mjs";
import { journey } from "../src/data/goal";
import { insightFacts, insightsNow } from "../src/data/insight";
import * as Store from "../src/data/store";
import { weekFor } from "../src/data/week";
import { addDays } from "../src/lib/dates";
import { aboutWhen, headed, headingWords, journeyOf } from "../src/lib/goal";
import { dayInsights, pickInsights, weekInsights, type InsightFacts } from "../src/lib/insight";
import { programme } from "../src/lib/plan";

vi.useFakeTimers({ toFake: ["Date"] }); afterAll(() => { vi.useRealTimers(); });

/** Nothing known at all. */
const none: InsightFacts = {
  starts: null, phase: null, next: null, done: [], after: null, week: null, sleep: null, sleepUsual: null, nights: [], hr: null, hrUsual: null, lift: null,
  tired: [], worked: [], untouched: [], covers: null, minutes: null, protein: null, kcal: null, steps: null, vo2: null, trend: null,
};
const PUSH = { name: "Push", type: "weights", works: ["chest", "shoulders", "triceps"] }, BENCH = { name: "Bench press", did: "70 kg × 8, 7, 6", next: "72.5 kg", up: false, change: 0 };
const nights = (hours: (number | null)[], trained: number[] = []) => hours.map((h, i) => ({ date: addDays("2027-03-15", i), hours: h, trained: trained.includes(i) }));
const day = (more: Partial<InsightFacts>) => dayInsights({ ...none, ...more })[0], week = (more: Partial<InsightFacts>) => weekInsights({ ...none, ...more })[0];
const CUT = { name: "Cut 1", day: 20, weeksLeft: 4, kcal: 2500, target: "4", aim: "Lose fat, hold your strength", before: { name: "Reset", kcal: 2800, target: "5" }, next: { name: "Cut 2", from: "2027-03-01", kcal: 2400, target: "6" } };

test("a new VO2 max that's gone up is worth a line, and one that hasn't isn't", () => {
  expect(week({ vo2: { now: "44.3", by: 1.2, moved: "1.2" } })).toMatchObject({ id: "fitter", area: "rest", text: expect.stringMatching(/^Your watch puts your VO2 max at 44\.3, up 1\.2 since you started\./), href: "#/progress/recovery" });
  expect(week({ vo2: { now: "44.3", by: -0.8, moved: "0.8" } })).toBeUndefined();
});
describe("about today", () => {
  test("nothing to go on, nothing said", () => { expect(pickInsights(none, 0)).toEqual({ day: null, week: null }); });
  test("a short night before a hard session comes first, with the week's sleep drawn", () => {
    const i = day({ next: PUSH, sleep: 5.5, sleepUsual: 7.2, nights: nights([7, 7.5, null, 7, 6.8, 7.4, 5.5], [1, 3]), lift: BENCH });
    expect(i).toMatchObject({ id: "short_night", area: "rest", text: expect.stringMatching(/^It's Push today, so give yourself a longer warm-up/) });
    expect(i.bars).toMatchObject({ values: [7, 7.5, null, 7, 6.8, 7.4, 5.5], line: 7.2, lit: [false, true, false, true, false, false, false], say: expect.stringMatching(/^Sleep, last 7 nights: Mon 7\sh, Tue 7\sh\s30\smin, Thu/) });
    expect(day({ next: { ...PUSH, type: "swim" }, sleep: 5.5, sleepUsual: 7.2, lift: null, tired: [] }).id).not.toBe("short_night");
  });
  test("what to do about today's main lift, from the last time you did it", () => {
    expect(day({ next: PUSH, lift: { ...BENCH, up: true } })).toMatchObject({ id: "ready", title: "Ready for more on bench press", text: "You did every rep last time, at 70 kg × 8, 7, 6. Today it goes up to 72.5 kg." });
    expect(day({ next: PUSH, lift: { ...BENCH, change: 0.02 } })).toMatchObject({ id: "stronger", title: "Bench press is going up" });
    expect(day({ next: PUSH, lift: BENCH })).toMatchObject({ id: "to_beat", text: "Bench press was 70 kg × 8, 7, 6 last time. One more rep on any set is progress." });
    expect(day({ next: PUSH })).toMatchObject({ id: "first", text: expect.stringMatching(/^Push is mostly your chest, shoulders and triceps\. Write down what you lift/) });
  });
  test("the same muscles two days running, and what a rest day is for", () => {
    expect(day({ next: PUSH, tired: ["shoulders", "back"] })).toMatchObject({ id: "same_muscles", text: "You worked your shoulders in the last two days, and Push uses them too. If they're still sore, start lighter and build up." });
    expect(day({ tired: ["legs", "lower back"], after: { name: "Push", date: "2027-03-19", works: ["chest"] } })).toMatchObject({ id: "repair", text: "Your legs and lower back did the work in the last two days. They repair today, ready for Push on Friday." });
    expect(day({ week: { done: 5, target: 5, daysLeft: 1 } }).id).toBe("target");
  });
  test("once you've trained it's about what you did, and what's next", () => {
    const done = [{ title: "Push", minutes: 52, sets: 14, works: ["chest", "shoulders"] }];
    expect(day({ done, after: { name: "Shoulders", date: "2027-03-19", works: ["shoulders"] } }).text).toBe("14 sets, most of them for your chest and shoulders. Shoulders on Friday uses your shoulders again, so eat and sleep well before then.");
    expect(day({ done, after: { name: "Legs", date: "2027-03-19", works: ["legs"] } }).text).toMatch(/Legs on Friday uses different muscles/);
    const klass = [{ title: "CrossFit", minutes: 60, sets: 0, works: [] }];   // nothing to count in a class, so it looks ahead
    expect(day({ done: klass, after: { name: "Lower body", date: "2027-03-19", works: ["legs", "lower back"] } })).toMatchObject({ id: "next_up", title: "Next up is Lower body", text: "It's on Friday and works your legs and lower back, so go easy on those until then." });
    expect(day({ done: klass, sleep: 7, sleepUsual: 7.1 }).text).toMatch(/^You trained on your usual amount of sleep/); expect(day({ done: klass })).toBeUndefined();
  });
  test("before day one it counts down, and says what helps", () => {
    expect(day({ starts: { inDays: 3, first: "Lower body" } })).toMatchObject({ id: "starts", title: "3 days until week 1", text: expect.stringMatching(/^First up is Lower body\. If you have a watch/) });
    expect(day({ starts: { inDays: 1, first: "" }, sleepUsual: 7 })).toMatchObject({ title: "Your programme starts tomorrow", text: expect.stringMatching(/^The app already knows/) });
  });
});

describe("about the week", () => {
  test("a new phase says what changed, and the last week says what's next", () => {
    expect(week({ phase: { ...CUT, day: 2 } })).toMatchObject({ id: "new_phase", title: "You've started Cut 1", text: "Calories go from 2,800 to 2,500 and sessions go from 5 to 4 a week. Lose fat, hold your strength." });
    expect(week({ phase: { ...CUT, weeksLeft: 1 } })).toMatchObject({ id: "next_phase", text: "Cut 2 starts on 1 Mar, with 2,400 kcal a day and 6 sessions a week." });
    expect(week({ phase: CUT })).toMatchObject({ id: "aim", text: "Lose fat, hold your strength. You have 4 weeks of it." });
  });
  test("losing weight with the lifts holding, or not", () => {
    expect(week({ trend: { aWeek: -0.5, losing: true, up: 3, lifts: 3 } })).toMatchObject({ id: "cut_works", text: expect.stringMatching(/^Your weight is coming down while all 3 of your main lifts are holding/) });
    expect(week({ trend: { aWeek: -0.5, losing: true, up: 1, lifts: 4 } })).toMatchObject({ id: "cut_costs", text: expect.stringMatching(/3 of your 4 main lifts have slipped/) });
    expect(week({ trend: { aWeek: -0.5, losing: false, up: 3, lifts: 3 } })).toBeUndefined();   // at the goal already
  });
  test("protein, sleep and training time on the days you train and the days you don't", () => {
    expect(week({ protein: { train: 172, rest: 121, target: 160 } })).toMatchObject({ id: "protein_rest", area: "food", text: expect.stringMatching(/170 g on days you train and 120 g on days you don't/) });
    expect(week({ nights: nights([8, 6, 8, 6, 8, 6, 8], [1, 3, 5]) })).toMatchObject({ id: "sleep_split", title: "Less sleep before you train", text: expect.stringMatching(/about 2\sh less before the days you trained/) });
    expect(week({ minutes: { now: 180, before: 120 } })).toMatchObject({ id: "load", title: "More training than last week", text: expect.stringMatching(/^3\sh so far, and 2\sh by this point last week\./) });
    expect(week({ minutes: { now: 125, before: 120 } })).toBeUndefined();
  });
  test("muscles with nothing yet, and the session that covers them", () => {
    expect(week({ worked: ["legs"], untouched: ["chest", "back"], covers: { name: "Push", date: "2027-03-19", muscles: ["chest"] } })).toMatchObject({ title: "Chest and back still to come", text: "Your legs have had sets this week. Push on Friday covers your chest." });
    expect(week({ worked: ["legs"], untouched: ["chest"], week: { done: 2, target: 5, daysLeft: 5 } })).toBeUndefined();   // far too soon to bring it up
  });
  test("one for today and one for the week, about different things, taking turns", () => {
    const f = { ...none, next: PUSH, lift: BENCH, protein: { train: 172, rest: 121, target: 160 }, trend: { aWeek: -0.5, losing: true, up: 3, lifts: 3 }, minutes: { now: 180, before: 120 } };
    const said = [0, 1, 2, 3].map((n) => pickInsights(f, n)); expect(new Set(said.map((x) => x.day!.id))).toEqual(new Set(["to_beat"]));
    expect(said.map((x) => x.week!.id)).toEqual(["cut_works", "protein_rest", "cut_works", "protein_rest"]);   // not another about training
  });
  test("plain words, short, with no telling-off and no exclamation marks", () => {
    const f: InsightFacts = { ...none, phase: { ...CUT, day: 2, weeksLeft: 1 }, next: PUSH, sleep: 5, sleepUsual: 7, hr: 50, hrUsual: 55, nights: nights([8, 6, 8, 6, 8, 6, 8], [1, 3, 5]), lift: BENCH, tired: ["chest"], worked: ["legs"], untouched: ["back"], covers: { name: "Back", date: "2027-03-19", muscles: ["back"] }, minutes: { now: 60, before: 180 }, week: { done: 1, target: 5, daysLeft: 3 }, protein: { train: 100, rest: 150, target: 170 }, kcal: { mean: 2900, target: 2500, days: 6 }, steps: { train: 9000, rest: 4000 }, trend: { aWeek: -0.6, losing: true, up: 0, lifts: 3 } };
    const all = [...dayInsights(f), ...weekInsights(f), ...weekInsights({ ...f, kcal: { mean: 1900, target: 2500, days: 6 } })]; expect(all.length).toBeGreaterThan(14);
    for (const i of all) { expect(i.title.length, i.title).toBeLessThan(48); expect(i.text.length, i.text).toBeLessThan(230); expect(i.title + i.text).not.toMatch(/fail|lazy|should have|must\b|only managed|disappoint|missed|!|—|undefined|NaN|null/i); expect(i.href).toMatch(/^#\/(progress|muscles|lifts|eating|plan)/); }
  });
});

const THURSDAY = "2027-03-25", MONDAY = "2027-03-22";
describe("from what's logged", () => {
  test("the facts are real figures, and what it says changes when they do", async () => {
    await start(THURSDAY);
    const f = insightFacts(); expect(f).toMatchObject({ starts: null, phase: { name: "Phase two" }, week: { target: 6, daysLeft: 3 }, sleepUsual: expect.any(Number), hrUsual: expect.any(Number) }); expect(f.nights).toHaveLength(7); expect(f.nights.at(-1)!.date).toBe(THURSDAY);
    const before = insightsNow(); expect(before.day).toMatchObject({ id: "did", text: expect.stringMatching(/^7 sets, most of them for your chest, shoulders and triceps\./) }); expect(before.week).toBeTruthy(); expect(insightsNow()).toBe(before);   // the same until something's logged
    const w = Store.sessionByKey("push@" + THURSDAY)!; Store.setFinished(w, false); expect(insightsNow().day!.id).not.toBe("did");
    Store.editSet(w, w.snapshot!.items[0], 0, { done: false }); Store.setFinished(w, true); expect(insightsNow().day!.text).toMatch(/^6 sets/);
  });
  test("no plan and nothing logged: no made-up insight, and an empty week", async () => {
    vi.setSystemTime(new Date(THURSDAY + "T14:00:00")); db.tables = {}; await Store.load({ id: "me" });
    expect(insightsNow()).toEqual({ day: null, week: null }); expect(journey()).toMatchObject({ start: null, now: null, goal: null, share: 0, reach: null });
    const w = weekFor(null, THURSDAY); expect(w).toMatchObject({ from: MONDAY, done: 0, target: null, line: "" }); expect(new Set(w.days.map((d) => d.state))).toEqual(new Set(["free"]));
  });
});

describe("the week's boxes", () => {
  test("what you did, what's planned and when to rest, a box a day", async () => {
    await start(THURSDAY);
    const w = weekFor(Store.planOn(THURSDAY), THURSDAY);
    expect([w.title, w.from, w.to, w.target]).toEqual(["This week", MONDAY, "2027-03-28", 6]); expect(w.days.map((d) => d.date)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(MONDAY, i)));
    expect(w.done).toBe(w.days.reduce((n, d) => n + d.sessions.length, 0)); expect(w.done).toBeGreaterThan(0);
    for (const d of w.days) { expect(d.now).toBe(d.date === THURSDAY); if (d.date < THURSDAY) expect(["done", "rest"]).toContain(d.state); if (d.state === "planned") { expect(d.date >= THURSDAY).toBe(true); expect(d.planned!.name).toBeTruthy(); } if (d.state === "done") expect(d.sessions[0].href).toMatch(/^#\/session\//); }
    expect(w.days.some((d) => d.state === "planned")).toBe(true); expect(w.line).toMatch(/to go|Target hit|minimum/);
  });
  test("a plan that starts on Friday 1 January: that's week 1, and the days before it aren't counted", async () => {
    const plan = { ...examplePlan("2027-01-01"), name: "New plan" }, load = async (today: string) => { vi.setSystemTime(new Date(today + "T12:00:00")); db.tables = { plans: [{ id: plan.id, name: plan.name, starts_on: plan.startsOn, ends_on: plan.endsOn, doc: plan, activated_at: "2026-12-30T08:00:00Z" }] }; await Store.load({ id: "me" }); return Store.currentPlan()!; };
    let now = await load("2026-12-30"); expect(programme(now.plan, "2026-12-30").text).toBe("Starts Fri 1 Jan");
    let w = weekFor(now.plan, now.when); expect(w.line).toBe("Your programme starts Fri 1 Jan."); expect(w.days.map((d) => d.state).slice(0, 4)).toEqual(["before", "before", "before", "before"]); expect(w.days.slice(4).some((d) => d.state === "planned")).toBe(true);
    now = await load("2027-01-01"); expect(programme(now.plan, "2027-01-01").text).toMatch(/^Week 1 of \d+$/);
    w = weekFor(now.plan, now.when); expect([w.title, w.done]).toEqual(["This week", 0]); expect(w.days.map((d) => d.state).slice(0, 4)).toEqual(["before", "before", "before", "before"]); expect(w.days[4]).toMatchObject({ date: "2027-01-01", now: true, state: "planned" });
  });
});

describe("start, now and goal", () => {
  const TODAY = "2027-03-25", line = (from: number, aWeek: number, weeks: number) => Array.from({ length: weeks * 7 + 1 }, (_, i) => ({ date: addDays(TODAY, -i), kg: from + (aWeek * (weeks * 7 - i)) / 7 }));
  test("how far you've come, and when you'd get there at this pace", () => {
    const j = journeyOf(line(100, -0.5, 8), 90, "2027-05-30", TODAY);
    expect(j.start!.kg).toBe(100); expect(j.now!.kg).toBeCloseTo(96.2, 1); expect(j.share).toBeCloseTo(0.38, 1); expect(j.left).toBeCloseTo(6.2, 1); expect(j.aWeek).toBeCloseTo(-0.5, 2);
    expect(j.reach).toBe(addDays(TODAY, Math.round((j.left! / 0.5) * 7))); expect(j.atEnd).toBeCloseTo(96.2 - 0.5 * (66 / 7), 0);
    expect(journeyOf(line(100, -0.5, 8), 95.9, "2027-05-30", TODAY)).toMatchObject({ there: true, share: 1, reach: null });
    expect(journeyOf(line(92, -0.5, 6), 88, "2027-05-30", TODAY).atEnd).toBe(88);   // it doesn't carry on past the goal
  });
  test("it never promises a date it can't work out", () => {
    expect(journeyOf(line(95, 0.3, 6), 90, "2027-05-30", TODAY)).toMatchObject({ share: 0, reach: null, atEnd: null });   // going the other way
    expect(journeyOf(line(95, 0.02, 6), 90, null, TODAY).reach).toBeNull(); expect(journeyOf([{ date: TODAY, kg: 95 }], 90, null, TODAY)).toMatchObject({ start: { kg: 95 }, share: 0, left: 5, aWeek: null, reach: null });
    expect(journeyOf(line(95, -0.5, 6), null, null, TODAY)).toMatchObject({ goal: null, left: null, share: 0, reach: null }); expect(journeyOf([], 90, null, TODAY)).toMatchObject({ start: null, now: null, left: null });
  });
  test("the pace in a sentence, honest and never a telling-off", () => {
    const say = (from: number, aWeek: number, weeks: number, goal: number | null = 90, ends: string | null = "2027-05-30") => headingWords(journeyOf(line(from, aWeek, weeks), goal, ends, TODAY), TODAY);
    expect(say(100, -0.5, 8)).toBe("At this pace you'd be about 91.5 kg when your plan ends on Sun 30 May, and at your goal around mid June."); expect(say(94, -0.5, 6)).toMatch(/^At this pace you'd get there around .*, before your plan ends\.$/);
    expect(say(94, -0.5, 6, 90, null)).toMatch(/^At this pace you'd get there around [\w ]+\.$/); expect(say(92.7, -0.4, 6)).toMatch(/^You're at your goal/);
    expect(say(95, 0.3, 6)).toBe("Your weight has gone up by about 0.3 kg a week lately. Your coach can help you work out why."); expect(say(95, 0.02, 6)).toBe("Your weight is steady just now.");
    expect(say(95, -0.5, 1)).toBe("Your pace shows after two weeks of weigh-ins."); expect(say(95, -0.5, 6, null)).toMatch(/^Set a goal weight/); expect(headingWords(journeyOf([], 90, null, TODAY), TODAY)).toBe("Log your first weigh-in and your line starts here.");
    expect(headed(journeyOf(line(95, 0.3, 6), 98, null, TODAY))).toBe("towards");   // someone who wants to gain
    expect(headingWords(journeyOf(line(130, -0.12, 8), 90, null, TODAY), TODAY)).toBe("It's going the right way, slowly.");
  });
  test("a time of the month, not a day", () => { expect([aboutWhen("2027-05-03", TODAY), aboutWhen("2027-05-15", TODAY), aboutWhen("2027-06-28", TODAY), aboutWhen("2028-01-15", TODAY)]).toEqual(["early May", "mid May", "late June", "mid January 2028"]); });
  test("your own start is the plan's, not years ago", async () => {
    await start(THURSDAY); const j = journey(), plan = Store.planOn(THURSDAY)!;
    expect(j.start!.date >= addDays(plan.startsOn, -7)).toBe(true); expect(j.now!.kg).toBeLessThan(j.start!.kg);
  });
});
