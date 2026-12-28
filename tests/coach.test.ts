/* What the coach can do, tested for real except for the database, which is a list in memory.
   Each card goes the whole way: what Claude sends → the server tidies it → the card says what
   it will do → you confirm → it's done → you undo it → everything is as it was. */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { examplePlan } from "./fixtures/example-plan.mjs";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }));
vi.mock("../src/lib/supabase", () => ({ needLogin: async () => {}, forgetLogin: async () => {}, friendlyError: (e: Error) => e.message, isNoConnection: () => false, supabase: {} }));
vi.mock("../src/data/phone", () => ({ HERE: "this phone", working: () => true, hold: async (_u: string, _h: unknown, done: (ok: boolean) => void) => done(true), release: async () => {}, held: async () => [], copyOf: async () => null, keepCopy: async () => {}, wipe: async () => {} }));
vi.mock("../src/data/db", () => {
  const t = (name: string) => (db.tables[name] ||= []);
  const put = (name: string, row: Row, on: string) => {
    const keys = on.split(","), i = t(name).findIndex((r) => keys.every((k) => String(r[k]) === String(row[k])));
    const next = structuredClone({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...(i >= 0 ? t(name)[i] : {}), ...row });
    if (i >= 0) t(name)[i] = next; else t(name).push(next);
    return next;
  };
  const drop = (name: string, gone: (r: Row) => boolean) => { const out = t(name).filter(gone); db.tables[name] = t(name).filter((r) => !gone(r)); if (name === "workouts") db.tables.sets = t("sets").filter((x) => !out.some((w) => w.id === x.workout_id)); };
  return {
    isClash: () => false, isOrphan: () => false, findId: async () => null,
    fetchAll: async (name: string) => structuredClone(t(name)), fetchIfThere: async (name: string) => structuredClone(t(name)),
    upsertOne: async (name: string, row: Row, on: string) => put(name, row, on), upsertMany: async (name: string, rows: Row[], on: string) => rows.map((r) => put(name, r, on)),
    deleteWhere: async (name: string, m: Row) => drop(name, (r) => Object.entries(m).every(([k, v]) => String(r[k]) === String(v))),
    deleteUpTo: async (name: string, col: string, until: string, w: { only?: Row; not?: Row } = {}) => drop(name, (r) => String(r[col]) <= until && Object.entries(w.only || {}).every(([k, v]) => r[k] === v) && Object.entries(w.not || {}).every(([k, v]) => r[k] !== v)),
  };
});
import * as Store from "../src/data/store";
import { actionProblem, carryOut, describeAction, takeBack, type ChatAction } from "../src/coach/actions";
import { buildCatalogue, buildContext, recentDecisions } from "../src/coach/context";
import { isDeep } from "../src/data/coachApi";
import { homeParts, setHome } from "../src/data/home";
import { addDays, mondayOf, todayDate } from "../src/lib/dates";
// @ts-expect-error plain JavaScript on purpose
import { buildTools } from "../server/tools.js";
// @ts-expect-error plain JavaScript on purpose
import { readReply } from "../server/chat.js";

const today = todayDate(), start = addDays(mondayOf(today), -7), plan = examplePlan(start), day = (n: number) => addDays(today, n);
const settled = async () => { for (let i = 0; i < 200 && (Store.queue.busy() || Store.queue.unsavedCount()); i++) await new Promise((r) => setTimeout(r, 5)); expect(Store.queue.unsavedCount()).toBe(0); };
/** Everything you'd notice: the plan as it stands, what's logged, notes and layout. */
const everything = () => JSON.parse(JSON.stringify({
  plan: Store.planOn(today), tomorrow: Store.planOn(day(1)), moves: Store.moves(today).map(({ key, day: d }) => ({ key, d })),
  sessions: Store.workoutsNewestFirst().map((w) => ({ key: w.key, minutes: w.minutes, effort: w.effort, notes: w.notes, done: w.completed, sets: Store.workoutSets(w.key).map((s) => [s.exercise, s.index, s.weight, s.amount, s.done, s.effort]) })),
  weight: Store.bodyweightEntries().map((b) => [b.measuredOn, b.weight]), checks: Store.checkResults().length, food: Store.rows("food").map((f) => f.name).sort(), notes: Store.coachNotes(), home: homeParts(),
}));

/** Exactly what Claude would send for each kind of card: every field, with the stand-ins. */
const press = { name: "Leg press", sets: 3, min: 8, max: 12, unit: "reps", load: "kg", per_side: false };
const SENT: Record<ChatAction["type"], Row> = {
  log_workout: { session: "push", title: "", kind: "weights", date: today, minutes: 0, effort: "not_said", notes: "", finished: false, exercises: [{ name: "Bench press", sets: [80, 80, 80].map((weight_kg, i) => ({ weight_kg, reps: 8, seconds: 0, effort: i === 2 ? "grind" : "not_said" })) }] },
  log_food: { date: today, meal: "lunch", items: [{ name: "chicken wrap", amount: 1, unit: "wrap", kcal: 520, protein_g: 32, carbs_g: 50, fat_g: 20, saved: "" }] },
  log_bodyweight: { date: today, kg: 81.2 },
  log_result: { what: "blood_pressure", date: today, figures: [{ name: "systolic", value: 142 }, { name: "diastolic", value: 88 }], note: "" },
  short_session: { session: "push", date: today, minutes: 30, lighter: true, why: "You're short on time." },
  swap_exercise: { target: "legs-a/squat", exercise: press, from: today, only_that_day: false, why: "It's easier on your knee." },
  add_exercise: { session: "push", exercise: { ...press, name: "Face pull" }, from: today, only_that_day: false, why: "Your shoulders need it." },
  remove_exercise: { target: "push/raise", from: today, only_that_day: false, why: "You asked." },
  move_session: { session: "push", day: day(2), why: "You're busy tomorrow." },
  edit_session: { session: "push", name: "Push", minutes: 40, per_fortnight: 3, days: [], from: today, why: "Shorter and more often." },
  add_session: { name: "Arms", kind: "weights", minutes: 30, per_fortnight: 2, days: [5], legs: false, where: "", note: "", exercises: [{ ...press, name: "Curl" }], from: today, why: "You asked." },
  remove_session: { session: "class", from: today, why: "You hate it." },
  set_stage: { session: "swim", stage: 2, why: "You can float now." },
  set_targets: { phase: "one", kcal: 2300, protein: 0, fat: 70, steps: 0, sessions: 0, why: "Weight has stalled." },
  set_phases: { starts_on: "", phases: [{ id: "one", name: "Phase one", ends_on: day(20), kcal: 2400, protein: 150, fat: 0, steps: 9000, sessions: 10, minimum: 6, aim: "Build the habit" }, { id: "", name: "Holiday", ends_on: day(27), kcal: 2700, protein: 140, fat: 0, steps: 8000, sessions: 4, minimum: 2, aim: "Enjoy it." }], why: "You're away." },
  set_goal: { goal: "Get to 78 kg", kg: 78, why: "New goal." },
  set_checkin: { checkin: "", date: day(5), items: ["Weigh in"], remove: false, why: "You asked." },
  set_rules: { rules: ["Sleep first.", "Protein at every meal."], why: "You asked." },
  build_plan: { name: "New year", goal: "Lose fat, keep strength.", goal_kg: 78, starts_on: day(3), phases: [{ name: "Cut", weeks: 6, kcal: 2200, protein: 160, fat: 0, steps: 10000, sessions: 8, minimum: 5, aim: "Steady loss." }, { name: "Hold", weeks: 2, kcal: 2600, protein: 160, fat: 80, steps: 9000, sessions: 8, minimum: 5, aim: "Hold" }],
    sessions: [{ name: "Upper", kind: "weights", minutes: 55, per_fortnight: 4, days: [], legs: false, where: "Gym", note: "", exercises: [{ ...press, name: "Bench press", min: 5, max: 8 }] }, { name: "Lower", kind: "weights", minutes: 60, per_fortnight: 4, days: [1, 4], legs: true, where: "", note: "", exercises: [press] }], checkins: [{ week: 4, items: ["Weigh in", "InBody"] }, { week: 40, items: ["Photos"] }], rules: ["Sleep first."] },
  arrange_home: { show: ["weight", "targets"], why: "You asked." },
  remember: { note: "Left knee is dodgy on deep squats." },
};
const tools = () => buildTools(buildCatalogue()) as { name: string; input_schema: { required: string[] } }[];
/** Claude's message → the card the app gets. */
const card = (type: ChatAction["type"], more: Row = {}): ChatAction => readReply({ stop_reason: "tool_use", content: [{ type: "tool_use", name: type, input: { ...SENT[type], replaces: "", ...more } }] }, tools()).actions[0];
const words = (a: ChatAction) => { const d = describeAction(a); return [d.title, ...d.lines, ...(d.warn || [])].join("\n"); };

beforeEach(async () => {
  db.tables = { plans: [{ id: plan.id, name: plan.name, starts_on: start, ends_on: plan.endsOn, doc: plan, activated_at: start + "T08:00:00Z" }], user_settings: [{ user_id: "me", coach_notes: "Two dogs.", prefs: {} }] };
  await Store.load({ id: "me" });
  Store.logBodyweight(day(-1), "82.5"); Store.logBodyweight(today, "82");
  await settled();
});

describe("every card", () => {
  test("the server's tools and the app's cards are the same list, field for field", () => {
    expect(tools().map((t) => t.name).sort()).toEqual(Object.keys(SENT).sort());
    for (const t of tools()) expect(Object.keys({ ...SENT[t.name as ChatAction["type"]], replaces: "" }).sort(), t.name).toEqual([...t.input_schema.required].sort());
  });
  for (const type of Object.keys(SENT) as ChatAction["type"][]) test(type + ": does what it says, and undo puts everything back", async () => {
    const a = card(type), before = everything();
    expect(actionProblem(a)).toBeNull();
    const said = describeAction(a);
    expect(said.title).not.toMatch(/another version/); expect(said.lines.length).toBeGreaterThan(0);
    expect(everything(), "a proposal changes nothing").toEqual(before);
    carryOut(a); await settled();
    expect(a.status).toBe("confirmed");
    const after = everything(); expect(after).not.toEqual(before);
    expect(describeAction(a), "the card still says what you agreed to").toEqual(said);
    await Store.refresh(); expect(everything(), "the database has it too").toEqual(after);
    expect(a.undo).toBeTruthy();
    takeBack(a); await settled();
    expect(a.status).toBe("undone"); expect(everything()).toEqual(before);
    await Store.refresh(); expect(everything()).toEqual(before);
    if (type !== "move_session" && type !== "short_session") { carryOut(a); await settled(); expect(a.status, "it can be done again").toBe("confirmed"); }
  });
});

describe("what the cards say and do", () => {
  test("bench 80 for 3x8, last set a grind", () => {
    const a = card("log_workout");
    expect(words(a)).toContain("Bench press: 80 kg × 8, 8, 8 (set 3 a grind)");
    carryOut(a);
    const w = Store.workoutsNewestFirst().find((x) => x.sessionKey === "push@" + today)!;
    expect(Store.setsOf(w.key, "Bench press").map((s) => [s.weight, s.amount, s.done, s.effort])).toEqual([["80", "8", true, null], ["80", "8", true, null], ["80", "8", true, "grind"]]);
  });
  test("logging never overwrites sets you've already done, and undo only takes back its own", async () => {
    const w = Store.sessionByKey("push@" + today)!, bench = w.snapshot!.items[0];
    Store.editSet(w, bench, 0, { weight: "60", amount: "8", done: true });
    const a = card("log_workout", { minutes: 50, notes: "felt good" }); carryOut(a);
    const sets = () => Store.setsOf(w.key, "Bench press").map((s) => s.weight);
    expect(sets()).toEqual(["60", "80", "80", "80"]);
    Store.editWorkout(Store.workout(w.key)!, { minutes: "55" });   // corrected by hand since
    takeBack(a); await settled();
    expect(sets()).toEqual(["60"]); expect(Store.workout(w.key)).toMatchObject({ minutes: "55", notes: "" });
  });
  test("a game that isn't in the plan becomes a session of its own", () => {
    const a = card("log_workout", { session: "other", title: "5-a-side", kind: "class", minutes: 60, effort: "solid", finished: true, exercises: [] });
    expect(describeAction(a).title).toBe("Log 5-a-side, today"); carryOut(a);
    const w = Store.workoutsNewestFirst()[0];
    expect([w.title, w.type, w.minutes, w.completed, Store.isExtra(w)]).toEqual(["5-a-side", "class", "60", true, true]);
    expect(Store.finished()).toEqual([]);   // it doesn't count towards the plan
  });
  test("food is marked as an estimate, unless it's one you've saved", () => {
    expect(words(card("log_food"))).toMatch(/Chicken wrap: 520 kcal, 32 g protein\nAn estimate/);
    Store.putRow("foods", { ...Store.fresh(), id: "abcdef12-0000-4000-8000-000000000000", name: "Protein bar", brand: "Grenade", barcode: null, ref: "", per: 100, unit: "g", kcal: 360, protein: 35, carbs: 30, fat: 14, servingName: "bar", servingAmount: 60 });
    expect(buildContext()).toContain("- Protein bar (Grenade) [f:abcdef] per 100 g: 360 kcal, 35 g protein; 1 bar = 60 g");
    const a = card("log_food", { items: [{ name: "Protein bar", amount: 2, unit: "bar", kcal: 999, protein_g: 1, carbs_g: 1, fat_g: 1, saved: "[f:abcdef]" }] });
    expect(words(a)).toContain("Protein bar, 2 bars: 432 kcal, 42 g protein"); expect(words(a)).not.toContain("estimate");
    carryOut(a); expect(Store.rows("food")[0]).toMatchObject({ estimated: false, kcal: 432, source: "coach" });
  });
  test("a worrying blood pressure sends you to your GP, before and after you confirm", () => {
    const a = card("log_result"); expect(words(a)).toMatch(/142\/88[\s\S]*See your GP/);
    carryOut(a); expect(describeAction(a).warn!.join()).toMatch(/See your GP/);
    expect(actionProblem(card("log_result", { figures: [{ name: "systolic", value: 80 }, { name: "diastolic", value: 120 }] }))).toMatch(/bigger/);
  });
  test("a short, lighter session keeps the main lifts, and only changes that day", () => {
    const a = card("short_session"); expect(words(a)).toMatch(/Bench press, 2 × 6–8/); carryOut(a);
    const s = (d: string) => Store.planOn(d)!.sessions.find((x) => x.key === "push")!;
    expect(s(today)).toMatchObject({ minutes: 30, ease: 0.9, cut: true }); expect(s(today).items[0].name).toBe("Bench press");
    expect(s(day(1))).toEqual(plan.sessions[1]);
    // A second one replaces the first instead of shortening it again.
    carryOut(card("short_session", { minutes: 45, lighter: false }));
    expect(s(today).minutes).toBe(45); expect(s(today).ease).toBeUndefined();
    expect(Store.planChanges().filter((c) => c.kind === "adjust_session" && !c.undoneAt)).toHaveLength(1);
  });
  test("new phases: the one you're in keeps its start, and later ones follow on", () => {
    carryOut(card("set_phases"));
    expect(Store.planOn(today)!.phases.map((f) => [f.id, f.from, f.to])).toEqual([["one", start, day(20)], ["holiday", day(21), day(27)]]);
    expect(Store.planOn(today)!.endsOn).toBe(day(27));
  });
  test("a whole new plan: dates, ids and weight steps are worked out, and it can be swapped back", () => {
    const a = card("build_plan"); expect(words(a)).toMatch(/New plan: New year[\s\S]*Cut, .*2,200 kcal[\s\S]*Replaces Example plan/);
    expect(describeAction(a).more!.map((m) => m.title)).toEqual(["Upper, 55 min, 2 a week", "Lower, 60 min, 2 a week (Mon, Thu)", "2 check-ins", "Rules"]);
    carryOut(a);
    const p = Store.basePlan()!;
    expect(p).toMatchObject({ name: "New year", startsOn: day(3), endsOn: addDays(day(3), 55), goalKg: 78 });
    expect(p.phases[0].aim).toBe("Steady loss"); expect(p.phases[1]).toMatchObject({ from: addDays(day(3), 42), fat: 80 }); expect(p.phases[0].fat).toBeUndefined();
    expect(p.sessions[1]).toMatchObject({ key: "lower", legs: true, days: [1, 4] }); expect(p.sessions[1].items[0]).toMatchObject({ id: "leg-press", inc: 5 }); expect(p.sessions[0].items[0].inc).toBe(2.5);
    expect(p.checkins.map((c) => c.date)).toEqual([addDays(day(3), 27), p.endsOn]);   // week 40 is after the end, so it's on the last day
    expect(Store.earlierPlans().map((x) => x.name)).toEqual(["Example plan"]);
    takeBack(a); expect(Store.basePlan()!.name).toBe("Example plan");
  });
  test("unsafe or impossible proposals can't be confirmed", () => {
    const bad = (t: ChatAction["type"], more: Row) => { const a = card(t, more), before = everything(), why = actionProblem(a); expect(() => carryOut(a)).toThrow(why!); expect(everything()).toEqual(before); return why; };
    expect(bad("set_targets", { kcal: 1200 })).toMatch(/GP or a dietitian/);
    expect(bad("set_targets", { fat: 260 })).toMatch(/more than the calories/);
    const crash = SENT.build_plan as { phases: Row[] };
    expect(bad("build_plan", { phases: [{ ...crash.phases[0], kcal: 1000 }] })).toMatch(/GP or a dietitian/);
    expect(bad("build_plan", { starts_on: day(-30) })).toMatch(/already gone/);
    expect(bad("build_plan", { sessions: [] })).toMatch(/at least one phase and one session/);
    expect(bad("log_workout", { date: day(1) })).toMatch(/today or earlier/);
    expect(bad("log_bodyweight", { kg: 8 })).toMatch(/doesn't look right/);
    expect(bad("move_session", { day: day(-1) })).toMatch(/today or a later day/);
    expect(bad("swap_exercise", { from: day(-3) })).toMatch(/start today at the earliest/);
    expect(bad("swap_exercise", { exercise: { ...press, name: "Plank" } })).toMatch(/already in/);
    expect(bad("edit_session", { minutes: 50, per_fortnight: 2 })).toMatch(/Nothing would change/);
    expect(bad("remove_session", { session: "nope" })).toMatch(/isn't in your plan/);
    expect(bad("arrange_home", { show: [] })).toMatch(/doesn't exist/);
  });
  test("a card this version doesn't know is shown safely, not crashed on", () => {
    const a = { id: "x", status: "proposed", type: "from_the_future" } as unknown as ChatAction;
    expect(describeAction(a).title).toMatch(/another version/); expect(actionProblem(a)).toMatch(/can't be used/); expect(() => carryOut(a)).toThrow();
  });
  test("a weight you've since corrected isn't thrown away by undo", () => {
    const a = card("log_bodyweight"); carryOut(a); Store.logBodyweight(today, "81");
    expect(() => takeBack(a)).toThrow(/changed that weight/); expect(Store.bodyweightEntries()[0].weight).toBe("81");
  });
});

describe("what the coach is told", () => {
  test("notes, plan, today, food, weight, results and set notes are all there", () => {
    const w = Store.sessionByKey("push@" + today)!; Store.editSet(w, w.snapshot!.items[0], 0, { weight: "60", amount: "8", done: true, note: "left shoulder tight" });
    carryOut(card("log_food")); carryOut(card("log_result"));
    const c = buildContext();
    for (const bit of ["Two dogs.", "Goal: Get stronger.", "phase Phase one", "[push/bench]", "Bench press: 60 kg × 8 (noted: set 1: left shoulder tight)", "In the gym now, not finished: Push.", "Today's targets: 2400 kcal, 150 g protein", "Left: 1880 kcal, 118 g protein", "Last weigh-ins: " + today + " 82", "Blood pressure: " + today + " 142/88. High: see your GP", "Calories, protein and steps [targets]"]) expect(c).toContain(bit);
    expect(buildContext(false)).not.toMatch(/\[push/);
  });
  test("it hears back what you did with its cards, and gets an unanswered plan in full", () => {
    const [yes, no, open] = [card("log_bodyweight"), card("set_goal"), card("build_plan")]; carryOut(yes); no.status = "dismissed";
    const said = recentDecisions([Store.newChatMessage("assistant", "", [yes, no, open])]);
    expect(said).toMatch(/Log weight, today: 81.2 kg → confirmed/); expect(said).toMatch(/Get to 78 kg.*→ dismissed/); expect(said).toMatch(/New plan: New year: \{"name":"New year".*→ not answered yet/);
  });
  test("only plan writing gets the slow, careful setting", () => {
    const deep = (t: string) => isDeep([Store.newChatMessage("user", t)]);
    expect(deep("Help me build a new plan")).toBe(true); expect(deep("Write me a 12 week programme")).toBe(true);
    expect(deep("Bench 80 for 3x8")).toBe(false); expect(deep("What's the plan today?")).toBe(false);
    expect(isDeep([Store.newChatMessage("assistant", "Here it is", [card("build_plan")]), Store.newChatMessage("user", "Make it 4 days")])).toBe(true);
  });
});

describe("the Today screen", () => {
  test("keeps your order, hides what you hid, and a new part turns up in its usual place", () => {
    setHome([{ id: "weight", shown: true }, { id: "targets", shown: true }, { id: "session", shown: false }]);
    expect(homeParts().map((p) => p.id + (p.shown ? "" : " off"))).toEqual(["weight", "targets", "session off", "block", "checkin"]);
  });
});

describe("starting fresh", () => {
  test("clears what's ticked up to the date, and leaves everything else", async () => {
    db.tables.workouts = [{ id: "old", user_id: "me", plan_version: "legacy-40wk", plan_session_key: "w1-A", performed_on: "2026-01-05", completed: true }];
    await Store.refresh();
    for (const d of [day(-3), day(-2), today]) carryOut(card("log_workout", { date: d }));
    carryOut(card("log_food", { date: day(-2) })); carryOut(card("log_food")); await settled();
    const n = (id: string) => Store.clearable().find((c) => c.id === id)!.days().length;
    expect([n("sessions"), n("food"), n("weight"), n("old")]).toEqual([3, 2, 2, 1]);
    await Store.clearData(["sessions", "food"], day(-1));
    expect([n("sessions"), n("food"), n("weight"), n("old")]).toEqual([1, 1, 2, 1]);
    expect(db.tables.sets).toHaveLength(3); expect(Store.basePlan()!.name).toBe("Example plan"); expect(Store.coachNotes()).toBe("Two dogs.");
    await Store.clearData(["old"], today); expect(n("old")).toBe(0); expect(n("sessions")).toBe(1);
  });
  test("won't start while something is unsaved", async () => {
    Store.logBodyweight(today, "80");
    await expect(Store.clearData(["weight"], today)).rejects.toThrow(/haven't been saved yet/); await settled();
    expect(Store.bodyweightEntries()).toHaveLength(2);
  });
});
