/* actions.ts — everything the coach can propose.

   A proposal is only a card on screen. Each kind below says what its card shows, what would
   stop it, what happens when you confirm it, and what's needed to take it back again.
   To add a kind: its shape in Shapes, an entry in KINDS, and a tool in server/tools.js. */
import * as Store from "../data/store";
import { logItems } from "../data/foodList";
import { HOME, homeId, homeParts, setHome } from "../data/home";
import { mealName, type Meal, type MealItem } from "../data/tables";
import { CHECKS, isCheckKind, PRESSURE_ADVICE, pressureLevel, resultProblem, resultText, type CheckKind } from "../lib/checkins";
import { addDays, dayDate, isDate, relativeDate, todayDate } from "../lib/dates";
import { amountText, pickOf, portion, timesOver, totals } from "../lib/food";
import { aWeek, describeChange, phaseOn, planAt, schemeText, snapshotOf, type ChangeBody, type Phase, type SessionFields, type SessionType } from "../lib/plan";
import { buildPlan, countInTwo, describePlan, slug, specProblem, timesInTwo, toExercise, toSession, type PlanSpec, type SpecCount, type SpecExercise, type SpecSession } from "../lib/planBuild";
import { num, setsText, type Effort } from "../lib/training";

export type ActionStatus = "proposed" | "confirmed" | "dismissed" | "undone" | "replaced";
export interface ProposedFood { name: string; amount: number; unit: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number; saved: string }
type ProposedPhase = { id: string; name: string; ends_on: string; kcal: number; protein: number; fat: number | null; steps: number; aim: string } & SpecCount;
type Shapes =
  | { type: "log_workout"; session: string; title?: string; kind?: SessionType; date: string; minutes: number | null; effort: Effort | null; notes: string; finished: boolean;
      exercises: { name: string; sets: { weight_kg: number | null; reps: number | null; seconds: number | null; effort: Effort | null }[] }[] }
  | { type: "log_food"; date: string; meal: Meal; items: ProposedFood[] }
  | { type: "log_bodyweight"; date: string; kg: number }
  | { type: "log_result"; what: CheckKind; date: string; figures: { name: string; value: number }[]; note: string }
  | { type: "short_session"; session: string; date: string; minutes: number | null; lighter: boolean; why: string }
  | { type: "lighter_week"; why: string }
  | { type: "push_plan_back"; weeks: number; why: string }
  | { type: "swap_exercise"; target: string; exercise: SpecExercise; from: string; only_that_day: boolean; why: string }
  | { type: "add_exercise"; session: string; exercise: SpecExercise; from: string; only_that_day: boolean; why: string }
  | { type: "remove_exercise"; target: string; from: string; only_that_day: boolean; why: string }
  | { type: "move_session"; session: string; day: string; why: string }
  | { type: "edit_session"; session: string; name: string; minutes: number; per_week?: number; per_fortnight?: number; days: number[]; from: string; why: string }
  | ({ type: "add_session"; from: string; why: string } & SpecSession)
  | { type: "remove_session"; session: string; from: string; why: string }
  | { type: "set_stage"; session: string; stage: number; why: string }
  | { type: "set_targets"; phase: string; kcal: number | null; protein: number | null; fat?: number | null; steps: number | null; sessions_a_week?: number | null; /** For two weeks, on older cards. */ sessions?: number | null; why: string }
  | { type: "set_phases"; starts_on: string; phases: ProposedPhase[]; why: string }
  | { type: "set_goal"; goal: string; kg: number | null; why: string }
  | { type: "set_checkin"; checkin: string; date: string; items: string[]; remove: boolean; why: string }
  | { type: "set_rules"; rules: string[]; why: string }
  | ({ type: "build_plan" } & PlanSpec)
  | { type: "arrange_home"; show: string[]; why: string }
  | { type: "remember"; note: string };
/** What it takes to put things back. */
type Undo = { change: string } | { changes: string[] } | { logged: Store.LoggedUndo } | { weight: { date: string; was: string | null } } | { check: string } | { food: string[] } | { note: string } | { plan: string } | { home: Store.Prefs["home"] };
export interface ActionText { title: string; lines: string[]; confirm: string; done: string; warn?: string[]; more?: { title: string; lines: string[] }[] }
/** `said` is the card as it was when you answered it, so a later change can't rewrite it. */
export type ChatAction = { id: string; status: ActionStatus; replaces?: string; said?: ActionText; undo?: Undo } & Shapes;

type Of<T extends ChatAction["type"]> = Extract<ChatAction, { type: T }>;
interface Kind<A> { says: (a: A) => ActionText; wrong: (a: A) => string | null; go: (a: A) => Undo | undefined }

const LOG = { confirm: "Log it", done: "Logged" };
const notYet = (d: string) => (!isDate(d) || d > todayDate() ? "The date must be today or earlier." : null);
const sessionName = (key: string, date = todayDate()) => Store.planOn(isDate(date) ? date : todayDate())?.sessions.find((x) => x.key === key)?.name || key;

// ---------------- changes to the plan ----------------
interface Move { body: ChangeBody; from: string; to?: string | null }
/** Most changes work the same way: turn the proposal into a dated plan change. */
function change<T extends ChatAction["type"]>(make: (a: Of<T>) => Move | null, title: string | ((a: Of<T>) => string) = "Change your plan", detail?: (a: Of<T>) => string[]): Kind<Of<T>> {
  return {
    says(a) {
      const c = make(a), plan = c && (Store.planOn(c.from) || Store.basePlan()), today = todayDate();
      const when = !c || !("from" in a) ? "" : c.to ? "Just " + relativeDate(c.from, today) : "From " + relativeDate(c.from, today) + " onwards";
      return { title: typeof title === "string" ? title : title(a), lines: [...(detail ? detail(a) : c && plan ? [describeChange(plan, c.body)] : []), when, "why" in a ? a.why : ""].filter(Boolean), confirm: "Make the change", done: "Plan changed" };
    },
    wrong(a) {
      if ("from" in a && !isDate(a.from)) return "The start date doesn't make sense.";
      const c = make(a);
      return c ? Store.changeBlocked(c.body, c.from) : "That isn't in your plan any more.";
    },
    go(a) { const c = make(a)!; return { change: Store.changePlan(c.body, c.from, c.to || null, "chat") }; },
  };
}
const day = (a: { from: string; only_that_day: boolean }) => ({ from: a.from, to: a.only_that_day ? a.from : null });
const legsIn = (session: string) => Store.planOn(todayDate())?.sessions.find((x) => x.key === session)?.legs;
function swapBody(target: string, exercise: SpecExercise): ChangeBody {
  const [session, item] = target.split("/");
  return { kind: "set_exercise", payload: { session, item, exercise: toExercise(exercise, legsIn(session)) } };
}
/** Only what's different from now, so the card doesn't list things that stay the same. */
function sessionFields(a: Of<"edit_session">): SessionFields {
  const s = Store.planOn(isDate(a.from) ? a.from : todayDate())?.sessions.find((x) => x.key === a.session), out: SessionFields = {};
  if (!s) return out;
  const days = Array.from(new Set(a.days)).sort(), now = days.length < 7 ? days : [];
  if (a.name.trim() && a.name.trim() !== s.name) out.name = a.name.trim();
  if (a.minutes && a.minutes !== s.minutes) out.minutes = a.minutes;
  if (timesInTwo(a) !== s.perBlock) out.perBlock = timesInTwo(a);
  if (now.join() !== (s.days || []).join()) out.days = now;
  return out;
}
/** The coach gives the phases from now to the end. The ones already over stay as they are. */
export function phasesFrom(a: Pick<Of<"set_phases">, "phases" | "starts_on">): Phase[] | null {
  const today = todayDate(), plan = Store.planOn(today), first = a.phases[0];
  if (!plan || !first) return null;
  const now = phaseOn(plan, today), out = plan.phases.filter((f) => f.to < today), same = now && (first.id === now.id || first.name.trim().toLowerCase() === now.name.toLowerCase());
  let from = now ? now.from : plan.startsOn > today && isDate(a.starts_on) && a.starts_on >= today ? a.starts_on : plan.startsOn;
  if (now && !same && now.from < today) { out.push({ ...now, to: addDays(today, -1) }); from = today; }
  for (const f of a.phases) {
    const was = plan.phases.find((x) => x.id === f.id) || plan.phases.find((x) => x.name.toLowerCase() === f.name.trim().toLowerCase()), taken = out.map((x) => x.id);
    if (!isDate(f.ends_on)) return null;
    out.push({ id: was && !taken.includes(was.id) ? was.id : slug(f.name, [...taken, ...plan.phases.map((x) => x.id)]), name: f.name.trim(), from, to: f.ends_on, kcal: f.kcal, ...(was?.kcalNote && was.kcal === f.kcal ? { kcalNote: was.kcalNote } : {}), protein: f.protein, ...(f.fat ? { fat: f.fat } : {}), steps: f.steps, ...countInTwo(f), aim: f.aim.trim().replace(/\.$/, "") });
    from = addDays(f.ends_on, 1);
  }
  return out;
}

// ---------------- food ----------------
/** What a proposed food comes to: your own numbers if it's one you've saved, otherwise an estimate. */
function foods(x: ProposedFood): MealItem[] {
  const saved = x.saved.replace(/[[\]\s]/g, ""), short = saved.slice(2), amount = x.amount > 0 ? x.amount : null, unit = x.unit.trim();
  if (short.length >= 4 && saved.startsWith("m:")) {
    const m = Store.rows("meals").find((y) => y.id.startsWith(short));
    if (m) return m.items.map((i) => timesOver(i, amount || 1));
  }
  if (short.length >= 4 && saved.startsWith("f:")) {
    const f = Store.rows("foods").find((y) => y.id.startsWith(short)), p = f && pickOf(f), known = p && [p.serving?.name, p.unit].find((u) => u?.toLowerCase() === unit.toLowerCase());
    if (p && known && amount) return [{ name: p.name, brand: p.brand, amount, unit: known, ...portion(p, amount, known), estimated: false, ref: p.ref }];
  }
  const g = (n: number) => Math.round(n * 10) / 10;
  return [{ name: x.name.trim().replace(/^./, (c) => c.toUpperCase()).slice(0, 200), brand: "", amount, unit: amount ? unit.slice(0, 40) || "serving" : "", kcal: Math.round(x.kcal), protein: g(x.protein_g), carbs: g(x.carbs_g), fat: g(x.fat_g), estimated: true, ref: "" }];
}
const isMeal = (m: string) => ["breakfast", "lunch", "dinner", "snacks", "drinks"].includes(m);

// ---------------- the kinds ----------------
const result = (a: Of<"log_result">) => Object.fromEntries((a.figures || []).filter((f) => isCheckKind(a.what) && CHECKS[a.what].fields.some((x) => x.key === f.name) && (f.value || a.what === "sleep")).map((f) => [f.name, f.value]));
const partName = (id: string) => HOME.find((h) => h.id === homeId(id))?.name || id, shows = (a: Of<"arrange_home">) => a.show.map(homeId);

const KINDS: { [T in ChatAction["type"]]: Kind<Of<T>> } = {
  log_workout: {
    says(a) {
      const today = todayDate(), other = a.session === "other", existing = other ? null : Store.sessionByKey(a.session + "@" + a.date);
      const lines = a.exercises.map((x) => {
        const item = existing?.snapshot?.items.find((i) => i.name.toLowerCase() === x.name.toLowerCase());
        const grind = x.sets.map((q, i) => (q.effort === "grind" ? i + 1 : 0)).filter(Boolean);
        return x.name + ": " + setsText(x.sets.map((q) => ({ weight: q.weight_kg, amount: q.reps ?? q.seconds, effort: q.effort })), item?.load || "kg") + (grind.length ? " (set " + grind.join(", ") + " a grind)" : "") + (item || other ? "" : " (extra)");
      });
      const facts = [a.minutes != null ? a.minutes + " min" : "", a.effort || ""].filter(Boolean).join(", ");
      if (facts) lines.push(facts);
      if (a.notes.trim()) lines.push("“" + a.notes.trim() + "”");
      return { ...LOG, title: "Log " + (other ? a.title || "a session" : sessionName(a.session, a.date)) + ", " + relativeDate(a.date, today), lines: [...lines, a.finished ? "Marks the session finished" : ""].filter(Boolean) };
    },
    wrong(a) {
      if (notYet(a.date)) return notYet(a.date);
      if (a.session !== "other" && !Store.sessionByKey(a.session + "@" + a.date)) return "That session isn't in your plan.";
      if (a.exercises.some((x) => !x.name.trim() || !x.sets.length || x.sets.length > 20)) return "One of the exercises has no sets.";
      const whole = (n: number | null) => n == null || (Number.isInteger(n) && n >= 0 && n < 100000);
      return whole(a.minutes) && a.exercises.every((x) => x.sets.every((q) => whole(q.reps) && whole(q.seconds) && (q.weight_kg == null || (q.weight_kg >= 0 && q.weight_kg < 1000)))) ? null : "One of the numbers doesn't make sense.";
    },
    go: (a) => ({ logged: Store.logFromChat(a) }),
  },
  log_food: {
    says(a) {
      const items = a.items.flatMap(foods), t = totals(items);
      return { ...LOG, title: "Log " + mealName(a.meal).toLowerCase() + ", " + relativeDate(a.date, todayDate()), lines: [
        ...items.map((i) => i.name + (i.amount && !(i.amount === 1 && i.name.toLowerCase().includes(i.unit)) ? ", " + amountText(i.amount, i.unit) : "") + ": " + i.kcal + " kcal, " + Math.round(i.protein || 0) + " g protein"),
        items.length > 1 ? "Total: " + t.kcal + " kcal, " + Math.round(t.protein) + " g protein" : "", t.estimated ? "An estimate. You can correct it on the Food screen." : ""].filter(Boolean) };
    },
    wrong(a) {
      if (Store.needsStage2()) return "Run the database update on the Today screen first.";
      if (!isDate(a.date) || a.date > addDays(todayDate(), 7)) return "That date doesn't make sense.";
      if (!a.items.length || !isMeal(a.meal) || a.items.some((x) => !x.name.trim())) return "There's no food on this card.";
      return a.items.every((x) => [x.kcal, x.protein_g, x.carbs_g, x.fat_g].every((n) => isFinite(n) && n >= 0) && x.kcal <= 10000 && x.protein_g <= 1000 && x.carbs_g <= 1000 && x.fat_g <= 1000) ? null : "One of the numbers doesn't make sense.";
    },
    go: (a) => ({ food: logItems(a.items.flatMap(foods), a.meal, a.date, "coach").map((e) => e.id) }),
  },
  log_bodyweight: {
    says: (a) => ({ ...LOG, title: "Log weight, " + relativeDate(a.date, todayDate()), lines: [num(a.kg) + " kg"] }),
    wrong: (a) => notYet(a.date) || (a.kg > 30 && a.kg < 300 ? null : "That weight doesn't look right."),
    go(a) {
      const was = Store.bodyweightEntries().find((b) => b.measuredOn === a.date)?.weight ?? null;
      Store.logBodyweight(a.date, String(a.kg));
      return { weight: { date: a.date, was } };
    },
  },
  log_result: {
    says(a) {
      const r = result(a), bp = a.what === "blood_pressure" && r.systolic && r.diastolic ? PRESSURE_ADVICE[pressureLevel(r.systolic, r.diastolic)] : [];
      return { ...LOG, title: "Log " + (CHECKS[a.what]?.name || "a result").toLowerCase() + ", " + relativeDate(a.date, todayDate()), lines: [resultProblem(a.what, r) ? "" : resultText({ kind: a.what, result: r }), a.note ? "“" + a.note + "”" : ""].filter(Boolean), warn: bp };
    },
    wrong: (a) => (Store.needsStage1() ? "Run the database update on the Today screen first." : notYet(a.date) || (isCheckKind(a.what) ? resultProblem(a.what, result(a)) : "The app can't keep that kind of result.")),
    go: (a) => ({ check: Store.addCheckResult(a.what, a.date, result(a), a.note || "") }),
  },
  short_session: {
    says(a) {
      const base = Store.basePlan(), full = base && isDate(a.date) ? planAt(base, Store.planChanges().filter((c) => c.kind !== "adjust_session"), a.date) : null;
      const all = (full && snapshotOf(full, a.session, a.date)?.items) || [], body = Store.adjustment(a.session, a.date, a.minutes || 0, a.lighter);
      const keep = body?.kind === "adjust_session" ? new Map(body.payload.keep.map((k) => [k.item, k.sets])) : new Map<string, number>(), out = all.filter((i) => !keep.has(i.id));
      return { title: (a.minutes ? "Shorter " : "Lighter ") + sessionName(a.session, a.date) + ", " + relativeDate(a.date, todayDate()), confirm: "Use this version", done: "Changed for that day",
        lines: [...all.filter((i) => keep.has(i.id)).map((i) => i.name + ", " + schemeText({ ...i, sets: keep.get(i.id)! })), out.length ? "Leaves out " + out.map((i) => i.name).join(", ") : "", a.minutes ? "About " + a.minutes + " minutes" : "", a.lighter ? "Weights about 10% down" : "", a.why].filter(Boolean) };
    },
    wrong(a) {
      if (!isDate(a.date)) return "That date doesn't make sense.";
      const body = Store.adjustment(a.session, a.date, a.minutes || 0, a.lighter);
      return body ? Store.changeBlocked(body, a.date) : "That session isn't in your plan.";
    },
    go: (a) => ({ change: Store.adjustSession(a.session, a.date, a.minutes || 0, a.lighter, "chat") }),
  },
  lighter_week: {
    says: (a) => ({ title: "Make the next 7 days lighter", lines: ["Every weights session: about 10% off the weights and a set fewer. Then it goes back to normal by itself.", a.why].filter(Boolean), confirm: "Make them lighter", done: "The next 7 days are lighter" }),
    wrong: () => Store.lighterWeekBlocked(),
    go: () => ({ changes: Store.lighterWeek("chat") }),
  },
  push_plan_back: {
    says(a) {
      const plan = Store.planOn(todayDate()), much = a.weeks === 1 ? "a week" : a.weeks + " weeks";
      return { title: "Move your plan back " + much, lines: [plan ? "You do " + (a.weeks === 1 ? "that week" : "those weeks") + " again and everything after moves back too, so your plan ends on " + dayDate(addDays(plan.endsOn, a.weeks * 7)) + " instead of " + dayDate(plan.endsOn) + "." : "", a.why].filter(Boolean), confirm: "Move it back", done: "Plan moved back" };
    },
    wrong: (a) => (a.weeks >= 1 && a.weeks <= 8 ? Store.pushBackBlocked(a.weeks * 7) : "A plan can move back by 1 to 8 weeks at a time."),
    go: (a) => ({ change: Store.pushBack(a.weeks * 7, "chat") }),
  },
  swap_exercise: change((a) => ({ body: swapBody(a.target, a.exercise), ...day(a) })),
  add_exercise: change((a) => ({ body: { kind: "add_exercise", payload: { session: a.session, id: "added-" + a.id.slice(0, 8), exercise: toExercise(a.exercise, legsIn(a.session)) } }, ...day(a) })),
  remove_exercise: change((a) => { const [session, item] = a.target.split("/"); return { body: { kind: "remove_exercise", payload: { session, item } }, ...day(a) }; }),
  move_session: {
    says: (a) => ({ title: "Move " + sessionName(a.session), lines: [isDate(a.day) ? "To " + dayDate(a.day) + ". The rest of your plan stays where it is." : "", a.why].filter(Boolean), confirm: "Move it", done: "Moved" }),
    wrong: (a) => Store.changeBlocked({ kind: "move_session", payload: { session: a.session, day: a.day } }, todayDate()),
    go: (a) => ({ change: Store.moveSession(a.session, a.day, "chat") }),
  },
  edit_session: change((a) => ({ body: { kind: "set_session", payload: { session: a.session, fields: sessionFields(a) } }, from: a.from }), (a) => "Change " + sessionName(a.session)),
  add_session: change((a) => ({ body: { kind: "add_session", payload: { session: toSession(a, Store.planOn(todayDate())?.sessions.map((x) => x.key)) } }, from: a.from }), "Add a session",
    (a) => { const s = toSession(a); return [describeChange({ sessions: [] } as never, { kind: "add_session", payload: { session: s } }).replace("New session: ", ""), ...s.items.map((i) => i.name + ", " + schemeText(i))]; }),
  remove_session: change((a) => ({ body: { kind: "remove_session", payload: { session: a.session } }, from: a.from }), (a) => "Take out " + sessionName(a.session)),
  set_stage: change((a) => ({ body: { kind: "set_stage", payload: { session: a.session, stage: a.stage - 1 } }, from: todayDate() })),
  set_targets: change((a) => {
    const fields: Record<string, number> = {};
    for (const [k, v] of [["kcal", a.kcal], ["protein", a.protein], ["fat", a.fat], ["steps", a.steps], ["target", a.sessions_a_week != null ? Math.round(a.sessions_a_week * 2) : a.sessions]] as const) if (v != null) fields[k] = v;
    return { body: { kind: "set_phase", payload: { phase: a.phase, fields } }, from: todayDate() };
  }, "Change your targets"),
  set_phases: change((a) => { const phases = phasesFrom(a); return phases && { body: { kind: "set_phases", payload: { phases } }, from: todayDate() }; }, "Change your phases",
    (a) => (phasesFrom(a) || []).filter((f) => f.to >= todayDate()).map((f) => f.name + ", " + dayDate(f.from) + " to " + dayDate(f.to) + ": " + f.kcal.toLocaleString("en-GB") + " kcal, " + f.protein + " g protein, " + aWeek(f.target) + " sessions a week")),
  set_goal: change((a) => ({ body: { kind: "set_goal", payload: { goal: a.goal.trim(), kg: a.kg } }, from: todayDate() }), "Change your goal"),
  set_checkin: change((a) => {
    const fresh = !Store.planOn(todayDate())?.checkins.some((c) => c.id === a.checkin), id = fresh && !a.remove ? "c-" + a.id.slice(0, 8) : a.checkin;
    return { body: a.remove ? { kind: "remove_checkin", payload: { id } } : { kind: "set_checkin", payload: { id, date: a.date, items: a.items.map((x) => x.trim()).filter(Boolean) } }, from: todayDate() };
  }, "Change your check-ins"),
  set_rules: change((a) => ({ body: { kind: "set_rules", payload: { rules: a.rules.map((r) => r.trim()).filter(Boolean) } }, from: todayDate() }), "Change your plan's rules", (a) => a.rules),
  build_plan: {
    says(a) {
      const old = Store.basePlan(), bad = specProblem(a, todayDate()), d = bad ? { lines: [], more: [] } : describePlan(buildPlan(a, a.id));
      return { title: "New plan: " + a.name, lines: [...d.lines, old ? "Replaces " + old.name + ". Everything you've logged stays in History, and you can go back." : ""].filter(Boolean), more: d.more, confirm: "Use this plan", done: "This is your plan now" };
    },
    wrong: (a) => (Store.needsUpdate() ? "Run the database update on the Today screen first." : specProblem(a, todayDate())),
    go(a) {
      const was = Store.basePlan()?.id;
      Store.loadPlan(buildPlan(a, crypto.randomUUID()));
      return was ? { plan: was } : undefined;
    },
  },
  arrange_home: {
    says: (a) => ({ title: "Change your Today screen", lines: ["Shows: " + a.show.map(partName).join(", "), ...(((off) => (off.length ? ["Hides: " + off.map((p) => p.name).join(", ")] : []))(homeParts().filter((p) => p.shown && !shows(a).includes(p.id)))), a.why].filter(Boolean), confirm: "Change it", done: "Today screen changed" }),
    wrong: (a) => (Store.needsStage1() ? "Run the database update on the Today screen first." : a.show.length && shows(a).every((id) => HOME.some((h) => h.id === id)) ? null : "That part doesn't exist on the Today screen."),
    go(a) {
      const home = Store.prefs().home;
      setHome([...shows(a).map((id) => ({ id, shown: true })), ...homeParts().filter((p) => !shows(a).includes(p.id)).map((p) => ({ id: p.id, shown: false }))]);
      return { home };
    },
  },
  remember: {
    says: (a) => ({ title: "Remember this about you", lines: [a.note], confirm: "Save note", done: "Saved to About you" }),
    wrong: (a) => (a.note.trim() ? null : "There's nothing to remember."),
    go(a) { Store.setCoachNotes((Store.coachNotes().trim() + "\n" + a.note.trim()).trim()); return { note: a.note.trim() }; },
  },
};

// ---------------- using them ----------------
const kindOf = (a: ChatAction) => KINDS[a.type] as Kind<ChatAction> | undefined;
/** What the card says. */
export function describeAction(a: ChatAction): ActionText {
  if (a.said) return a.said;
  try { return kindOf(a)!.says(a); } catch { return { title: "A card from another version of the app", lines: [], confirm: "OK", done: "Done" }; }
}
/** Why a proposal can't be carried out, or null. */
export function actionProblem(a: ChatAction): string | null {
  try { return kindOf(a)!.wrong(a); } catch { return "This card can't be used. Ask the coach again."; }
}
/** Do it. Only ever called from a confirm button. */
export function carryOut(a: ChatAction): void {
  const bad = actionProblem(a);
  if (bad) throw new Error(bad);
  const said = kindOf(a)!.says(a), undo = kindOf(a)!.go(a);
  a.said = said; a.status = "confirmed";
  if (undo) a.undo = undo; else delete a.undo;
}
/** Say no, or mark it as overtaken by a newer card. */
export function turnDown(a: ChatAction, status: "dismissed" | "replaced" = "dismissed"): void { a.said = describeAction(a); a.status = status; }
/** Take back something you confirmed. It removes what the card added, even if you've corrected it since. */
export function takeBack(a: ChatAction): void {
  const u = a.undo;
  if (!u) return;
  if ("change" in u) Store.undoChange(u.change);
  else if ("changes" in u) u.changes.forEach(Store.undoChange);
  else if ("logged" in u) Store.undoLogged(u.logged);
  else if ("weight" in u) {
    const now = Store.bodyweightEntries().find((b) => b.measuredOn === u.weight.date)?.weight;
    if (now != null && a.type === "log_bodyweight" && Number(now) !== a.kg) throw new Error("You've changed that weight since, so it's been left alone.");
    if (u.weight.was == null) Store.deleteBodyweight(u.weight.date); else Store.logBodyweight(u.weight.date, u.weight.was);
  }
  else if ("check" in u) { const c = Store.checkResults(undefined, true).find((x) => x.id === u.check); if (c) Store.deleteCheckResult(c); }
  else if ("food" in u) for (const id of u.food) { const e = Store.row("food", id); if (e) Store.dropRow("food", e); }
  else if ("note" in u) { const lines = Store.coachNotes().split("\n"), at = lines.lastIndexOf(u.note); if (at >= 0) Store.setCoachNotes(lines.filter((_, i) => i !== at).join("\n")); }
  else if ("plan" in u) { const p = Store.planById(u.plan); if (!p) throw new Error("Your earlier plan hasn't loaded. Try again with signal."); Store.loadPlan(p); }
  else if ("home" in u) Store.setPrefs({ home: u.home });
  a.status = "undone"; delete a.undo;
}
