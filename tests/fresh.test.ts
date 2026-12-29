/* Starting fresh: plans that begin on any day, weeks that still run Monday to Sunday, a plan
   copied out of a document, and nothing from before day one counting. */
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
vi.mock("../src/lib/supabase", async () => (await import("./fixtures/memory-db")).supabase);
vi.mock("../src/data/phone", async () => (await import("./fixtures/memory-db")).phone);
vi.mock("../src/data/db", async () => (await import("./fixtures/memory-db")).database);
import { db } from "./fixtures/memory-db";
import { settled, start } from "./fixtures/start";
import { examplePlan } from "./fixtures/example-plan.mjs";
import * as F from "../src/data/figures";
import * as Garmin from "../src/data/garmin";
import * as Store from "../src/data/store";
import { buildContext } from "../src/coach/context";
import { weekSoFar } from "../src/data/call";
import { planInExport, type ExportFile } from "../src/data/exportImport";
import { addDays } from "../src/lib/dates";
import { numbered, phaseFrom, phaseWeeks, planProblem, programme, restarted, stageIndex, weekOf, weekOn } from "../src/lib/plan";
import { buildPlan, specProblem } from "../src/lib/planBuild";
import { draftOf, startToSuggest, type PlanRead } from "../src/lib/planRead";
// @ts-expect-error the server is plain JavaScript on purpose
import * as read from "../server/read.js";
// @ts-expect-error the server is plain JavaScript on purpose
import { COPY_PLAN, tidy } from "../server/tools.js";

vi.useFakeTimers({ toFake: ["Date"] });
afterAll(() => { vi.useRealTimers(); });
const NEW = "bbbbbbbb-0000-4000-8000-000000000002", FRIDAY = "2027-01-01";
/** Four weeks, a short week over New Year, then eight weeks. */
const old = numbered(examplePlan("2026-11-30"));

describe("a plan that starts on a Friday", () => {
  const plan = restarted(old, "two", FRIDAY, NEW);
  test("that part week is week 1, and the plan ends where it would have", () => {
    expect(planProblem(plan)).toBeNull(); expect(plan).toMatchObject({ id: NEW, startsOn: FRIDAY, endsOn: "2027-02-28" });
    expect(["2026-12-29", FRIDAY, "2027-01-03", "2027-01-04", "2027-02-28", "2027-03-01"].map((d) => programme(plan, d).text)).toEqual(["Starts Fri 1 Jan", "Week 1 of 9", "Week 1 of 9", "Week 2 of 9", "Week 9 of 9", "Finished Sun 28 Feb"]);
    expect(phaseWeeks(plan, plan.phases[0])).toBe("Weeks 1 to 9");
  });
  test("only the phases left are in it, and measuring your starting point lands on day one", () => {
    expect(plan.phases.map((f) => [f.name, f.from, f.to])).toEqual([["Phase two", FRIDAY, "2027-02-28"]]);
    expect(plan.checkins.map((c) => [c.date, c.items[0]])).toEqual([[FRIDAY, "InBody at the gym"]]);
    expect(stageIndex(plan, plan.sessions.find((s) => s.key === "swim")!, FRIDAY)).toBe(0);   // back to the first stage, not half-way
  });
  test("the first week asks for its share, counted from the Friday", () => {
    expect(weekOf(plan, FRIDAY)).toEqual({ from: "2026-12-28", first: FRIDAY, to: "2027-01-03", days: 3, target: 3, floor: 1 });
    expect(weekOf(plan, "2026-12-31")).toBeNull();
  });
  test("starting it in another year moves everything by whole weeks", () => {
    const later = restarted(old, "one", "2027-09-15", NEW);
    expect(planProblem(later)).toBeNull(); expect(weekOn(later, later.endsOn)).toBe(weekOn(old, old.endsOn));
    for (const f of later.phases) expect(new Date(f.to + "T12:00:00Z").getUTCDay()).toBe(0);
  });
  test("which phase to begin with: the one that day is in, unless it's nearly over. From the top once the plan's done", () => {
    expect([FRIDAY, "2026-12-29", "2026-11-30", "2026-12-20", "2027-06-01"].map((d) => phaseFrom(old, d).name)).toEqual(["Phase two", "Phase two", "Phase one", "Phase one", "Phase one"]);
    expect(phaseFrom(old, "2026-12-28").name).toBe("Short week");
  });
});

describe("the start date it suggests", () => {
  test("the one you picked, then a plan that's still to come, then New Year, then today", () => {
    expect(startToSuggest("2026-12-29", null, "2026-11-30")).toBe(FRIDAY); expect(startToSuggest("2027-01-04", null, null)).toBe(FRIDAY);
    expect(startToSuggest("2026-12-29", "2027-01-11", null)).toBe("2027-01-11"); expect(startToSuggest("2026-12-29", null, "2027-01-04")).toBe("2027-01-04");
    expect(startToSuggest("2027-05-05", FRIDAY, FRIDAY)).toBe("2027-05-05"); expect(startToSuggest("2026-12-10", null, null)).toBe("2026-12-10");
  });
});

// ---------------- a plan out of a document ----------------
const phase = { name: "Build", weeks: 6, ends_on: "", kcal: 2300, protein: 160, fat: null, steps: 9000, sessions_a_week: 3, fewest_a_week: 2, aim: "Get stronger" };
const lift = { name: "Bench press", sets: 3, min: 6, max: 8, unit: "reps" as const, load: "kg" as const, per_side: false, note: "" };
const session = { name: "Upper", kind: "weights" as const, minutes: 50, per_week: 3, days: [1, 3, 5], legs: false, where: "", note: "", exercises: [lift] };
const doc: PlanRead = { found: true, name: "Spring plan", goal: "Lose fat", goal_kg: 80, starts_on: "", phases: [phase], sessions: [session], checkins: [{ week: 4, on: "", items: ["Weigh in"] }, { week: null, on: "", items: ["Lost"] }], rules: ["Sleep first."], missing: [] };

describe("a plan copied out of your own document", () => {
  test("everything it says is used as it is, and nothing needs typing", () => {
    const d = draftOf(doc, FRIDAY, null); expect(d).toMatchObject({ needs: [], says: [] }); expect(specProblem(d.spec, "2026-12-29")).toBeNull();
    const plan = buildPlan(d.spec, NEW);
    expect(plan).toMatchObject({ name: "Spring plan", startsOn: FRIDAY, endsOn: "2027-02-07", goalKg: 80 }); expect(plan.phases[0]).toMatchObject({ kcal: 2300, protein: 160, steps: 9000, target: 6, floor: 4 });
    expect(plan.checkins).toMatchObject([{ date: "2027-01-24", items: ["Weigh in"] }]);   // the end of week 4. The one with no day is left out.
  });
  test("what it doesn't say is asked for, never made up", () => {
    const bare = { ...doc, phases: [{ ...phase, weeks: null, kcal: null, protein: null, steps: null }] }, d = draftOf(bare, FRIDAY, null);
    expect(d.needs).toEqual(["weeks", "kcal", "protein", "steps"]);
    const done = draftOf(bare, FRIDAY, null, { weeks: 8, kcal: 2200, protein: 150, steps: 8000 }); expect(done.needs).toEqual([]);
    expect(buildPlan(done.spec, NEW)).toMatchObject({ endsOn: "2027-02-21", phases: [{ kcal: 2200, protein: 150, steps: 8000 }] });
  });
  test("or carried over from the plan you're on, and it says so", () => {
    const d = draftOf({ ...doc, phases: [{ ...phase, protein: null, steps: null }] }, FRIDAY, old);
    expect(d.needs).toEqual([]); expect(d.spec.phases[0]).toMatchObject({ kcal: 2300, protein: 150, steps: 8000 });
    expect(d.says[0]).toBe("It doesn't say your protein and steps, so they're carried over from the plan you're on.");
  });
  test("a later phase that says nothing new keeps the one before's, and real dates are used", () => {
    const d = draftOf({ ...doc, starts_on: "2027-03-03", phases: [{ ...phase, weeks: null, ends_on: "2027-03-28" }, { ...phase, name: "Peak", kcal: null, ends_on: "2027-04-18" }] }, FRIDAY, old), plan = buildPlan(d.spec, NEW);
    expect(d.says).toEqual([]); expect(plan.phases.map((f) => [f.name, f.from, f.to, f.kcal])).toEqual([["Build", "2027-03-03", "2027-03-28", 2300], ["Peak", "2027-03-29", "2027-04-18", 2300]]);
  });
  test("a session with no length gets an estimate, and it says that too", () => {
    const d = draftOf({ ...doc, sessions: [{ ...session, minutes: 0, exercises: Array(6).fill(0).map((_, i) => ({ ...lift, name: "Lift " + i })) }], missing: ["Rest times.", " BMR ", ""] }, FRIDAY, null);
    expect(d.spec.sessions[0].minutes).toBeGreaterThanOrEqual(35); expect(d.spec.sessions[0].minutes).toBeLessThanOrEqual(75); expect(d.spec.sessions[0].minutes % 5).toBe(0);
    expect(d.says).toEqual(["It doesn't say how long every session takes, so some times are estimates.", "It leaves out rest times and BMR."]);
  });
  test("too little to eat is refused, wherever the plan came from", () => { expect(specProblem(draftOf({ ...doc, phases: [{ ...phase, kcal: 1100 }] }, FRIDAY, null).spec, "2026-12-29")).toMatch(/GP or a dietitian/); });
});

describe("the server's side of it", () => {
  test("words alone will do for a plan, and for nothing else", () => {
    expect(read.readRequest({ job: "plan", files: [], text: " Week 1: bench " })).toEqual({ job: "plan", files: [], note: "", words: "Week 1: bench" });
    expect(read.readRequest({ job: "plan", files: [] })).toBeNull(); expect(read.readRequest({ job: "food", files: [], text: "a banana" })).toBeNull();
    expect(read.readRequest({ job: "plan", files: [], text: "x".repeat(70000) }).words).toHaveLength(60000);
  });
  test("whatever comes back is made to fit, and nothing means it doesn't say", () => {
    const got = tidy(COPY_PLAN.input_schema, { found: true, name: "P", phases: [{ name: "One", weeks: "6", kcal: 0 }], sessions: [{ name: "Upper", kind: "weights", exercises: [{ name: "Bench press", sets: 3 }] }], extra: 1 }) as PlanRead;
    expect(got.phases[0]).toMatchObject({ weeks: 6, kcal: null, protein: null, ends_on: "" }); expect(got).toMatchObject({ starts_on: "", goal_kg: null, checkins: [], rules: [], missing: [] }); expect(got).not.toHaveProperty("extra");
    expect(got.sessions[0]).toMatchObject({ minutes: 0, days: [], legs: false });
  });
});

test("an export has the plan you were on, as it stood", () => {
  const change = { id: "c1", plan_id: old.id, kind: "set_goal", payload: { goal: "Swim a mile", kg: null }, effective_from: "2026-12-01", effective_to: null, summary: "", source: "app", undone_at: null, created_at: "2026-12-01T09:00:00Z" };
  vi.setSystemTime(new Date("2026-12-29T14:00:00"));
  const file = { tables: { plans: [{ id: NEW, doc: { ...old, id: NEW, name: "Older" }, activated_at: "2026-10-01T09:00:00Z" }, { id: old.id, doc: old, activated_at: "2026-11-30T09:00:00Z" }], plan_changes: [change] } } as unknown as ExportFile;
  expect(planInExport(file)).toMatchObject({ name: "Example plan", goal: "Swim a mile" }); expect(planInExport({ tables: {} } as unknown as ExportFile)).toBeNull();
});

// ---------------- day one ----------------
const TODAY = "2027-03-25", DAY_ONE = "2027-03-23";   // a Tuesday, with nine weeks of practice before it
describe("nothing from before day one counts", () => {
  beforeEach(async () => { await start(TODAY); });
  const count = (id: string) => Store.clearable().find((c) => c.id === id)!.days().length;

  test("until that day comes everything still counts, and from then on only what's new does", async () => {
    const before = F.sessionsIn("2027-03-01", TODAY).length; expect(before).toBeGreaterThan(5);
    Store.setPrefs({ startedOn: "2027-04-01" }); expect(F.sessionsIn("2027-03-01", TODAY)).toHaveLength(before); expect(Store.dayOne()).toBe("");
    Store.setPrefs({ startedOn: DAY_ONE }); expect(F.sessionsIn("2027-03-01", TODAY).every((w) => w.date >= DAY_ONE)).toBe(true);
    expect(F.firstDay()! >= DAY_ONE).toBe(true); expect(Store.weighIns().every((w) => w.date >= DAY_ONE)).toBe(true); expect(Store.weighIns(true).length).toBeGreaterThan(Store.weighIns().length);
    expect(Store.checkResults().every((c) => c.date >= DAY_ONE)).toBe(true); expect(Store.checkResults(undefined, true)).toHaveLength(2);
    expect(Store.workoutsNewestFirst().length).toBeGreaterThan(before);   // History still has them all
    expect(Garmin.unlogged(TODAY).every((a) => a.date >= DAY_ONE)).toBe(true); await settled();
  });
  test("the first week counts from day one, not from its Monday", async () => {
    expect(weekSoFar(TODAY)!.done).toBeGreaterThan(1);
    Store.loadPlan(restarted(Store.basePlan()!, "two", DAY_ONE, NEW)); Store.setPrefs({ startedOn: DAY_ONE });
    expect(F.sessionsIn("2027-03-22", TODAY).map((w) => w.date)).not.toContain("2027-03-22"); expect(weekSoFar(TODAY)!.done).toBe(F.sessionsIn(DAY_ONE, TODAY).length); await settled();
  });
  test("the watch's older days are only for what's usual, never for the averages", async () => {
    const m = F.metric("sleep"), usual = F.usual(m, addDays(DAY_ONE, 0));
    Store.setPrefs({ startedOn: DAY_ONE }); expect(F.averageOf(m, "2027-03-01", TODAY)!.n).toBeLessThanOrEqual(3); expect(F.usual(m, DAY_ONE)).toEqual(usual); expect(usual).toBeTruthy(); await settled();
  });
  test("the coach is told, before and after", async () => {
    Store.setPrefs({ startedOn: "2027-04-01" }); expect(buildContext()).toContain("They're starting fresh on 2027-04-01, and everything before that is practice.");
    Store.setPrefs({ startedOn: DAY_ONE }); expect(buildContext()).toContain("They started fresh on 2027-03-23. Anything dated before it is old practice"); await settled();
  });
  test("erasing takes the old plan with its changes, and keeps it to hand so you can start it again", async () => {
    const was = Store.basePlan()!; expect([count("plans"), count("results")]).toEqual([1, 2]);
    await Store.clearData(["sessions", "weight", "results", "plans"], addDays(DAY_ONE, -1));
    expect(Store.basePlan()).toBeNull(); expect([count("plans"), count("results"), db.tables.plans.length]).toEqual([0, 0, 0]); expect(Store.planAside()?.name).toBe(was.name);
    expect(Store.workoutsNewestFirst().every((w) => w.date >= DAY_ONE)).toBe(true);
    const again = restarted(Store.planAside()!, "two", DAY_ONE, NEW); Store.loadPlan(again); await settled(); expect(Store.basePlan()).toMatchObject({ id: NEW, startsOn: DAY_ONE }); expect(db.tables.plans).toHaveLength(1);
  });
});
