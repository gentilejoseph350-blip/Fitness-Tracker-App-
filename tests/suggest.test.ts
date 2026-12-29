/* The coach's suggestions, the weekly wins and the line worth knowing. The rules are tried one at
   a time, then the whole thing against 9 weeks of made-up data. */
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database);
import { db } from "./fixtures/memory-db";
import { settled, start } from "./fixtures/start";
import { buildContext } from "../src/coach/context";
import * as Store from "../src/data/store";
import * as Suggest from "../src/data/suggest";
import { whyToday } from "../src/data/why";
import { winsOf } from "../src/data/wins";
import { addDays } from "../src/lib/dates";
import { suggestions, type SuggestFacts } from "../src/lib/suggest";
import { EVERY_LINE, whyFor, type WhyFacts } from "../src/lib/why";

/** All well: nothing worth suggesting. */
const fine: SuggestFacts = {
  call: "train", plan: true, eased: false, pressure: null, pain: null, gap: 1, hardWeeks: 3, sleep: { hours: 7.4, nights: 7, usual: 7.3 }, kg: 90, losing: 0.5,
  food: { days: 6, kcal: 2200, protein: 150 }, targets: { kcal: 2300, protein: 160, steps: 9000 }, steps: { a: 9100, days: 7 }, stuck: null, ready: null, quiet: null, weighed: 2, photos: 10,
};
const ids = (more: Partial<SuggestFacts>) => suggestions({ ...fine, ...more }).map((s) => s.id), only = (more: Partial<SuggestFacts>) => { const all = suggestions({ ...fine, ...more }); expect(all).toHaveLength(1); return all[0]; };
const stuck = { name: "Bench press", session: "push", sessionName: "Push", item: "bench", at: "70 kg × 8", weeks: 4, min: 6, max: 8 };

describe("what the coach suggests", () => {
  test("nothing at all when all's well, or when there's nothing to go on", () => {
    expect(ids({})).toEqual([]);
    expect(ids({ gap: null, sleep: null, kg: null, losing: null, food: null, targets: null, steps: null, weighed: null, photos: null })).toEqual([]);
  });
  test("each one says what it goes by", () => {
    expect(only({ sleep: { hours: 6.1, nights: 6, usual: 7.2 } }).why).toMatch(/^You've averaged 6\sh\s6\smin over the last 6 nights, and your usual is 7\sh\s12\smin\./);
    expect(only({ food: { days: 5, kcal: 2200, protein: 90 } }).why).toMatch(/^You've averaged 90 g a day over 5 logged days, and your target is 160 g\./);
    expect(only({ steps: { a: 4100, days: 6 } }).why).toMatch(/^You've averaged 4,100 steps over the last 6 days, and your target is 9,000\./);
    expect(only({ ready: { name: "Bench press", did: "70 kg × 8, 8, 8", next: "72.5 kg" } })).toMatchObject({ title: "Go up on bench press today", why: expect.stringMatching(/^You did 70 kg × 8, 8, 8 last time.*Try 72\.5 kg\./), away: 1 });
    expect(only({ quiet: "hamstrings" }).why).toMatch(/estimate, nothing you've logged in two weeks has worked your hamstrings/);
    expect(only({ photos: 42 }).why).toMatch(/6 weeks ago/);
  });
  test("health comes first, and points to a professional", () => {
    const all = suggestions({ ...fine, pressure: { level: "high", text: "142/89" }, pain: { times: 2, last: "Legs yesterday" }, sleep: { hours: 5.5, nights: 7, usual: 7 }, food: { days: 6, kcal: 2200, protein: 60 } });
    expect(all.map((s) => s.id)).toEqual(["pressure", "pain", "sleep", "protein"]);
    expect(all[0]).toMatchObject({ title: expect.stringContaining("GP"), why: expect.stringContaining("isn't a diagnosis") }); expect(all[1].why).toMatch(/physio or your GP/);
    expect(only({ pressure: { level: "very_high", text: "182/121" } }).why).toMatch(/ring your GP, or 111/);
    expect(ids({ pain: { times: 1, last: "Legs yesterday" } })).toEqual([]);   // the coach's call already brings up one sore note
  });
  test("an easier week after a break or a long run of full weeks, unless this one's already lighter", () => {
    expect(only({ gap: 14 })).toMatchObject({ title: "Ease yourself back in", act: { do: { what: "lighter_week" } } }); expect(only({ hardWeeks: 7 }).why).toMatch(/7 weeks in a row/);
    expect(ids({ gap: 14, eased: true })).toEqual([]); expect(ids({ hardWeeks: 7, eased: true })).toEqual([]); expect(ids({ hardWeeks: 7, plan: false })).toEqual([]);
  });
  test("losing weight too fast is never cheered: it says to slow down and eat to the target", () => {
    const s = only({ losing: 1.4, food: { days: 6, kcal: 1700, protein: 150 } });
    expect(s.id).toBe("too_fast"); expect(s.why).toMatch(/1\.4 kg a week.*eating about 1,700 kcal, and your target is 2,300/);
    expect(ids({ losing: 0.8 })).toEqual([]);
  });
  test("it doesn't repeat what the coach's call has just said, or nag about a lift that's holding while you lose weight", () => {
    const tired = { sleep: { hours: 5.5, nights: 7, usual: 7 }, ready: { name: "Bench press", did: "x", next: "y" } };
    expect(ids({ ...tired, call: "rest" })).toEqual([]); expect(ids({ ...tired, call: "train" })).toEqual(["sleep", "ready"]);
    expect(ids({ stuck, losing: 0.5 })).toEqual([]); expect(only({ stuck, losing: 0 })).toMatchObject({ act: { label: "Switch to 8–10 reps", do: { what: "reps", session: "push", item: "bench", min: 8, max: 10 } } });
  });
  test("plain words: short titles, and never a telling-off", () => {
    const all = suggestions({ ...fine, call: "train", losing: 0, pressure: { level: "high", text: "142/89" }, pain: { times: 3, last: "Legs today" }, gap: 12, sleep: { hours: 5.5, nights: 7, usual: 7 }, food: { days: 6, kcal: 2200, protein: 60 }, steps: { a: 1000, days: 7 }, stuck, ready: { name: "Dips", did: "x", next: "y" }, quiet: "chest", weighed: 20, photos: 60 });
    expect(all).toHaveLength(11);
    for (const s of all) { expect(s.title.length, s.title).toBeLessThan(48); expect(s.why.length, s.why).toBeLessThan(260); expect(s.title + s.why).not.toMatch(/fail|lazy|should have|must|only managed|disappoint|!/i); }
  });
});

const THURSDAY = "2027-03-25", MONDAY = "2027-03-22", LAST = "2027-03-15";
describe("from what's logged", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  afterAll(() => { vi.useRealTimers(); });
  const now = () => Suggest.suggestedNow().map((s) => s.id);
  /** Half the protein for the last ten days. */
  const lessProtein = (d: Parameters<NonNullable<Parameters<typeof start>[2]>>[0]) => { for (const e of d.rows.food_entries) if ((e.eaten_on as string) > addDays(THURSDAY, -10)) e.protein_g = Number(e.protein_g) / 2; };
  test("the facts come from the real figures", async () => {
    await start(THURSDAY);
    expect(Suggest.suggestFacts()).toMatchObject({ plan: true, eased: false, pressure: null, pain: null, food: { days: 6 }, targets: { protein: 160 }, sleep: { nights: 7 }, stuck: { name: "Bench press" } });
  });
  test("not now hides one for a week, the coach stops mentioning it, and undo brings it back", async () => {
    await start(THURSDAY, {}, lessProtein);
    expect(now()).toContain("protein"); expect(buildContext()).toContain("## What the app is also suggesting"); expect(buildContext()).toContain("- Get a bit more protein in.");
    Suggest.putOff("protein", 7); await settled();
    expect(now()).not.toContain("protein"); expect(buildContext()).not.toContain("Get a bit more protein in"); expect((db.tables.user_settings[0].prefs as Store.Prefs).notNow).toEqual({ protein: addDays(THURSDAY, 7) });
    Suggest.bringBack("protein"); expect(now()).toContain("protein");
    Suggest.putOff("protein", 1); expect(now()).not.toContain("protein"); expect(Suggest.suggestedNow(addDays(THURSDAY, 1)).map((s) => s.id)).toContain("protein");
  });
  test("a lighter week is really made, and undone", async () => {
    await start(THURSDAY);
    const before = Store.planChanges().length, { said, undo } = Suggest.carryOut("deload", { what: "lighter_week" });
    expect(said).toBe("The next 7 days are lighter"); expect(Store.planChanges().length).toBeGreaterThan(before); expect(Suggest.suggestFacts().eased).toBe(true); expect(Store.prefs().notNow.deload).toBe(addDays(THURSDAY, 14));
    undo(); expect(Suggest.suggestFacts().eased).toBe(false); expect(Store.prefs().notNow.deload).toBeUndefined();
  });
  test("what the weekly check-in is already suggesting isn't said twice", async () => {
    await start(MONDAY);   // the check-in for the week before is up, about the same stuck lift
    const { dueReview, reviewFor } = await import("../src/data/review"), week = dueReview()!;
    expect(week).toBe(LAST); expect(now()).not.toContain(reviewFor(week).advice.id);
  });
  test("wins: only good news, counted from what's logged", async () => {
    await start(THURSDAY);
    const wins = winsOf(MONDAY), text = wins.map((w) => w.text).join("\n");
    expect(wins.length).toBeGreaterThan(2); expect(wins.length).toBeLessThanOrEqual(5);
    expect(text).toMatch(/^Personal best: back squat 100 kg × 6$/m); expect(text).toMatch(/^3 sessions done, 2 h 37 min in all$/m);
    expect(text).not.toMatch(/missed|only|behind|still|\b0\b(?!\.)/i);
    expect(winsOf("2027-04-05")).toEqual([]);   // a week that hasn't happened yet
  });
  test("a week with nothing in it has no wins, and nothing is said about it", async () => {
    await start(THURSDAY, {}, (d) => { for (const t of ["workouts", "workout_sets", "food_entries", "bodyweight", "garmin_days", "garmin_activities"]) d.rows[t] = (d.rows[t] || []).filter((r) => String(r.performed_on || r.eaten_on || r.measured_on || r.day || "") < MONDAY && t !== "workout_sets"); d.days.clear(); });
    expect(winsOf(MONDAY)).toEqual([]);
  });
});

describe("worth knowing", () => {
  const all: WhyFacts = { losing: true, lifts: true, swims: true, watch: true, pressure: true, drinks: true }, none: WhyFacts = { losing: false, lifts: false, swims: false, watch: false, pressure: false, drinks: false };
  test("the same all day, a new one tomorrow, and every one gets its turn", () => {
    const year = Array.from({ length: 365 }, (_, i) => whyFor(addDays("2027-01-01", i), all).text);
    for (let i = 1; i < year.length; i++) expect(year[i]).not.toBe(year[i - 1]);
    expect(whyFor("2027-01-01", all).text).toBe(year[0]); expect(new Set(year).size).toBe(EVERY_LINE.length);
    for (let i = 14; i < year.length; i++) expect(year.slice(i - 14, i)).not.toContain(year[i]);
  });
  test("only what applies to you", () => {
    const lines = new Set(Array.from({ length: 400 }, (_, i) => whyFor(addDays("2027-01-01", i), none).text));
    expect([...lines].some((l) => /swim|bar\.|beer|watch says/i.test(l))).toBe(false); expect(lines.size).toBeGreaterThan(20);
  });
  test("short, plain, and safe", () => {
    for (const { text } of EVERY_LINE) { expect(text.length, text).toBeLessThan(200); expect(text, text).toMatch(/^[A-Z].*[.]$/); expect(text).not.toMatch(/—|guarantee|cure|detox|must |never eat|burns? fat/i); }
  });
  test("lines from your own plan and figures turn up too, with real numbers", async () => {
    await start(THURSDAY);
    const month = Array.from({ length: 32 }, (_, i) => whyToday(addDays(THURSDAY, i - 31))!.text);
    expect(month.join("\n")).toMatch(/Your target is 6 sessions a week and your minimum is 4/); expect(month.join("\n")).toMatch(/Your protein target of 160 g is about 1\.9 g for each kilo/); expect(month.join("\n")).toMatch(/Your usual resting heart rate is 5\d/);
    for (let i = 1; i < month.length; i++) expect(month.slice(Math.max(0, i - 12), i), "day " + i).not.toContain(month[i]);
  });
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
});
