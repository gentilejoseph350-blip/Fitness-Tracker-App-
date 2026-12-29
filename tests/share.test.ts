/* What goes on a picture you share, and what never does unless you add it. How it's drawn is
   checked in a real browser: see the "sharing" part of tests/e2e/run.mjs. */
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database);
import { settled, start } from "./fixtures/start";
import * as F from "../src/data/figures";
import * as Share from "../src/data/share";
import * as Store from "../src/data/store";
import { levelOf, MUSCLE_IDS } from "../src/lib/exercises";
import type { PlanItem } from "../src/lib/plan";

const THURSDAY = "2027-03-25", MONDAY = "2027-03-22", TUESDAY = "2027-03-23";
vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => { vi.useRealTimers(); });
const session = (title: string, date: string) => Store.workoutsNewestFirst().find((w) => w.title === title && w.date === date)!;
const lift = (name: string, load: PlanItem["load"] = "kg", unit: PlanItem["unit"] = "reps"): PlanItem => ({ id: name, name, sets: 3, min: 6, max: 10, unit, load } as PlanItem);
/** Log and finish a session outside the plan. */
function trained(title: string, date: string, lifts: [PlanItem, ...[string, string][]][], type: "weights" | "class" | "swim" = "weights") {
  const w = Store.addExtra(title, type, date);
  for (const [item, ...sets] of lifts) { Store.addToSession(w, item); sets.forEach(([weight, amount], i) => Store.editSet(w, item, i, { weight, amount, done: true })); }
  Store.setFinished(w, true);
  return w;
}

describe("personal bests", () => {
  beforeEach(() => start(THURSDAY));
  test("each time a lift beat every day before it, newest first, but never the first time", () => {
    const squats = F.personalBests().filter((b) => b.name === "Back squat");
    expect(squats).toHaveLength(8);   // nine weeks, and the first has nothing to beat
    expect(squats[0]).toMatchObject({ date: MONDAY, set: { weight: 100, amount: 6 }, before: { date: "2027-03-15", set: { weight: 97.5 } }, tested: false });
    expect(F.personalBests().filter((b) => b.name === "Bench press").map((b) => b.set.weight)).toEqual([70, 67.5, 65, 62.5]);   // stuck since, so no more
    expect(F.personalBests().map((b) => b.date)).toEqual([...F.personalBests().map((b) => b.date)].sort().reverse());
  });
  test("a lighter day, or matching your best, isn't one", async () => {
    await start(THURSDAY, {}, (d) => { const w = d.rows.workouts.filter((x) => x.plan_session_key === "legs-a@" + MONDAY)[0]; (w.plan_snapshot as { ease?: boolean }).ease = true; });
    expect(F.personalBests().find((b) => b.name === "Back squat")!.date).toBe("2027-03-15");
  });
  test("tested one-rep maxes count from the second one, if they went up", () => {
    const tested = () => F.personalBests().filter((b) => b.tested);
    Store.saveOneRepMax("deadlift", 140); expect(tested()).toEqual([]);
    vi.setSystemTime(new Date(THURSDAY + "T15:00:00")); Store.saveOneRepMax("deadlift", 138); expect(tested()).toEqual([]);
    vi.setSystemTime(new Date(THURSDAY + "T16:00:00")); Store.saveOneRepMax("deadlift", 150);
    expect(tested()).toMatchObject([{ name: "Deadlift", date: THURSDAY, set: { weight: 150, amount: 1 }, before: { set: { weight: 140 } } }]);
    expect(F.bestsIn(MONDAY, THURSDAY).map((b) => b.name)).toEqual(["Deadlift", "Back squat"]);
    // A second go the same day replaces the first, and still says what it beat.
    vi.setSystemTime(new Date(THURSDAY + "T17:00:00")); Store.saveOneRepMax("deadlift", 155);
    expect(tested()).toMatchObject([{ set: { weight: 155 }, before: { set: { weight: 140 } } }]);
    // A best set and a tested max on one lift, on one day, are two different things to share.
    Store.saveOneRepMax("bench", 90); vi.setSystemTime(new Date(THURSDAY + "T18:00:00")); Store.saveOneRepMax("bench", 95); trained("Upper", THURSDAY, [[lift("Bench press"), ["80", "8"]]]);
    const ids = Share.optionsFor("best").map((o) => o.id); expect(new Set(ids).size).toBe(ids.length);
    expect(Share.posterFor("best", "Bench press@" + THURSDAY)!.poster.big).toEqual(["80 kg", "For 8 reps"]); expect(Share.posterFor("best", "Bench press@" + THURSDAY + "@tested")!.poster.big).toEqual(["95 kg", "One-rep max"]);
  });
  test("kg lifted counts both hands, and never your own weight", () => {
    const w = trained("Upper", THURSDAY, [[lift("Shoulder press", "per_hand"), ["20", "10"]], [lift("Pull-ups", "added"), ["5", "6"], ["", "8"]], [lift("Plank", "none", "seconds"), ["", "60"]]]);
    expect(F.liftedIn([w])).toBe(20 * 10 * 2 + 5 * 6);
  });
});

describe("the pictures", () => {
  beforeEach(() => start(THURSDAY));
  test("a session: each lift's best set, how long, how much, and which were personal bests", () => {
    const { poster, file } = Share.posterFor("session", session("Legs A", MONDAY).key)!;
    expect(poster).toMatchObject({ when: "Mon 22 Mar", name: "Legs A", lines: [{ name: "Back squat", value: "100 kg × 6", best: true }], figures: [{ value: "60", label: "minutes" }, { value: "3", label: "sets" }, { value: "1.7", label: "tonnes lifted" }] });
    expect(file).toBe("fat2fit-legs-a-2027-03-22");
    const push = Share.posterFor("session", session("Push", THURSDAY).key)!.poster;
    expect(push.lines).toEqual([{ name: "Bench press", value: "70 kg × 8", best: false }, { name: "Dips", value: "+5 kg × 8", best: false }, { name: "Lateral raise", value: "8 kg × 14", best: false }]);
  });
  test("a session with no lifts says how long and how far instead", () => {
    const game = trained("Football", "2027-03-21", [], "class");
    expect(Share.posterFor("session", game.key)!.poster).toMatchObject({ name: "Football", lines: [], figures: [], big: ["62 min", "5.2 km"] });
    const swim = Store.workoutsNewestFirst().find((w) => w.title === "Swim")!;
    expect(Share.posterFor("session", swim.key)!.poster).toMatchObject({ big: ["30 min", "600 m"], lines: [] });   // metres, as swims are measured
    Store.editSet(swim, swim.snapshot!.items[0], 0, { done: true });   // tick a drill and it's listed, with the time and distance above
    expect(Share.posterFor("session", swim.key)!.poster).toMatchObject({ big: [], lines: [{ name: "Front float", value: "4 × 10 s" }], figures: [{ value: "30", label: "minutes" }, { value: "600", label: "metres" }] });
  });
  test("a personal best: what, how much, and what it beat", () => {
    const [first] = Share.optionsFor("best"); expect(first).toEqual({ id: "Back squat@" + MONDAY, name: "Back squat 100 kg × 6, Mon 22 Mar" });
    expect(Share.posterFor("best", first.id)!.poster).toMatchObject({ when: "Mon 22 Mar", banner: "Personal best", name: "Back squat", big: ["100 kg", "For 6 reps"], note: "Before: 97.5 kg × 6, 15 Mar." });
    trained("Upper", "2027-03-01", [[lift("Shoulder press", "per_hand"), ["20", "10"]]]); trained("Upper", THURSDAY, [[lift("Shoulder press", "per_hand"), ["24", "10"]]]);
    expect(Share.posterFor("best", "Shoulder press@" + THURSDAY)!.poster.note).toBe("In each hand. Before: 20 kg × 10, 1 Mar.");
  });
  test("a week: seven days, each session and how long it took", () => {
    const { poster } = Share.posterFor("week", MONDAY)!;
    expect(poster).toMatchObject({ when: "22 to 28 Mar", name: "3 sessions", figures: [{ value: "2 h 37", label: "trained" }, { label: "tonnes lifted" }, { value: "1", label: "personal best" }], lines: [{ name: "Back squat", value: "100 kg × 6", best: true }] });
    expect(poster.week!.map((d) => d.letter).join("")).toBe("MTWTFSS");
    expect(poster.week!.map((d) => d.sessions.map((s) => s.minutes))).toEqual([[60], [47], [], [50], [], [], []]);
    expect(Share.posterFor("week", "2027-02-22")!.poster.when).toBe("22 to 28 Feb"); expect(Share.posterFor("week", "2027-03-01")!.poster.when).toBe("1 to 7 Mar");
  });
  test("a month: every day, in the right column, with the days still to come left open", () => {
    const { poster } = Share.posterFor("month", "2027-03-01")!, { gap, days } = poster.month!;
    expect(gap).toBe(0); expect(days).toHaveLength(31); expect(days.filter((d) => d.later).map((d) => d.n)).toEqual([26, 27, 28, 29, 30, 31]);
    expect(days.filter((d) => d.count).map((d) => d.n)).toEqual([1, 2, 4, 5, 8, 9, 11, 15, 16, 18, 19, 22, 23, 25]);
    expect(poster).toMatchObject({ when: "March 2027", name: "14 sessions", note: "8 weights sessions, 4 classes, 2 swims." });
    expect(Share.posterFor("month", "2027-02-01")!.poster.month).toMatchObject({ gap: 0 });
  });
  test("nothing to show for something unfinished, missing or empty", () => {
    const w = Store.addExtra("Later", "weights", THURSDAY);
    expect(Share.posterFor("session", w.key)).toBeNull(); expect(Share.posterFor("session", "nope")).toBeNull(); expect(Share.posterFor("best", "Back squat@2020-01-01")).toBeNull(); expect(Share.posterFor("week", "2027-04-05")).toBeNull();
    expect(Share.optionsFor("session").some((o) => o.name.startsWith("Later"))).toBe(false);
  });
  test("a link leads back to the same thing", () => {
    for (const kind of ["session", "best", "week", "month"] as const) { const { id } = Share.optionsFor(kind)[0], arg = decodeURIComponent(Share.shareHref(kind, id).split("/")[2]); expect(Share.readShare(arg)).toEqual({ kind, id, photo: false }); expect(Share.posterFor(kind, id)).toBeTruthy(); }
    expect(Share.readShare("week")).toEqual({ kind: "week", id: "", photo: false }); expect(Share.readShare("rubbish@1")).toEqual({ kind: "session", id: "", photo: false });
    expect(Share.readShare(decodeURIComponent(Share.shareHref("session", "legs-a@" + MONDAY, true).split("/")[2]))).toEqual({ kind: "session", id: "legs-a@" + MONDAY, photo: true });
  });
});

describe("the muscle map on a picture", () => {
  beforeEach(() => start(THURSDAY));
  test("a session is shaded against its own most worked muscle, and the words say which", () => {
    const { map } = Share.posterFor("session", session("Legs A", MONDAY).key)!.poster; expect(map).toMatchObject({ shade: { quads: 4, glutes: 4, lower_back: 2, chest: 0, biceps: 0 } }); expect(map!.most).toMatch(/^Mostly (glutes, quads|quads, glutes) and /);
    const push = Share.posterFor("session", session("Push", THURSDAY).key)!.poster.map!; expect(push.shade.chest).toBe(4); expect(push.shade.quads).toBe(0);
  });
  test("nothing with no sets to go by has one, and a best doesn't either", () => {
    expect(Share.posterFor("session", session("Fitness class", TUESDAY).key)!.poster.map).toBeUndefined(); expect(Share.posterFor("best", "Back squat@" + MONDAY)!.poster.map).toBeUndefined();
    const w = trained("Odd one", THURSDAY, [[lift("Something nobody's heard of"), ["10", "10"]]]); expect(Share.posterFor("session", w.key)!.poster.map).toBeUndefined();
  });
  test("a week uses the same shades as the app's own map, and a month its average week", () => {
    const week = F.musclesIn(MONDAY, THURSDAY).sets, shade = Share.posterFor("week", MONDAY)!.poster.map!.shade; for (const m of MUSCLE_IDS) expect(shade[m], m).toBe(levelOf(week[m]));
    const month = F.musclesIn("2027-03-01", THURSDAY).sets, by = Share.posterFor("month", "2027-03-01")!.poster.map!.shade; for (const m of MUSCLE_IDS) expect(by[m], m).toBe(levelOf(month[m] / (25 / 7)));
  });
});

describe("what's private stays off unless you add it", () => {
  beforeEach(() => start(THURSDAY));
  test("weight, heart rate, calories, sleep and steps are only ever offered as extras", async () => {
    Store.editWorkout(session("Legs A", MONDAY), { notes: "Knee sore, saw the physio" }); await settled();
    const all = [Share.posterFor("session", session("Legs A", MONDAY).key)!, Share.posterFor("session", session("Fitness class", TUESDAY).key)!, Share.posterFor("best", "Back squat@" + MONDAY)!, Share.posterFor("week", MONDAY)!, Share.posterFor("month", "2027-03-01")!];
    expect(all.map((x) => x.extras.map((e) => e.id))).toEqual([["hr", "kcal"], ["hr", "kcal"], ["weight"], ["weight", "sleep", "hr", "steps"], ["weight", "sleep", "hr", "steps"]]);
    const own = Store.weighIns().map((w) => String(w.kg));
    for (const { poster, extras, file } of all) {
      const shown = JSON.stringify(poster) + file;
      for (const e of extras) expect(shown).not.toContain(e.value);
      expect(shown).not.toMatch(/my weight|heart|kcal|calorie|sleep|steps|knee|physio|glasgow|fat %|body/i);
      for (const kg of own) expect(shown).not.toContain('"' + kg);
      // Notes, and the names Garmin gives activities, aren't even offered.
      expect(JSON.stringify(extras)).not.toMatch(/knee|physio|glasgow/i);
    }
  });
  test("extras say what they are, and there are none without the figures", async () => {
    const x = Share.posterFor("week", MONDAY)!.extras;
    expect(x[0]).toMatchObject({ name: "My weight" }); expect(x[0].value).toMatch(/^8\d\.\d kg$/); expect(x[0].label).toMatch(/^my weight, down 0\.\d$/);
    expect(x.find((e) => e.id === "sleep")!.value).toMatch(/^\d h( \d+)?$/);
    await start(THURSDAY, { watch: false }, (d) => { d.rows.bodyweight = []; });
    expect(Share.posterFor("week", MONDAY)!.extras).toEqual([]); expect(Share.posterFor("session", session("Legs A", MONDAY).key)!.extras).toEqual([]);
  });
});
