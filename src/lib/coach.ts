/* coach.ts — the chat's side of the bargain, without any network code.
   - ChatAction: something the coach PROPOSES. Nothing happens until you tap confirm.
   - describeAction: what the card says.
   - buildContext: the facts sent with each message (also used by "Copy for Claude").
   - buildCatalogue: the exact ids the coach may refer to, so it can't invent a session. */
import * as Store from "../data/store";
import { addDays, dayDate, isDate, longDate, relativeDate, todayDate } from "./dates";
import { blockOn, describeChange, phaseOn, schemeText, snapshotOf, weekOn, type ChangeBody, type Exercise, type Load, type Unit } from "./plan";
import { num, setsText, weekAverage, type Effort } from "./training";

export type ActionStatus = "proposed" | "confirmed" | "dismissed";
interface ProposedExercise { name: string; sets: number; min: number | null; max: number | null; unit: Unit; load: Load; per_side: boolean }
export type ChatAction = { id: string; status: ActionStatus } & (
  | { type: "log_workout"; session: string; date: string; minutes: number | null; effort: Effort | null; notes: string; finished: boolean;
      exercises: { name: string; sets: { weight_kg: number | null; reps: number | null; seconds: number | null; effort: Effort | null }[] }[] }
  | { type: "log_bodyweight"; date: string; kg: number }
  | { type: "swap_exercise"; target: string; exercise: ProposedExercise; from: string; only_that_day: boolean; why: string }
  | { type: "add_exercise"; session: string; exercise: ProposedExercise; from: string; only_that_day: boolean; why: string }
  | { type: "remove_exercise"; target: string; from: string; only_that_day: boolean; why: string }
  | { type: "set_targets"; phase: string; kcal: number | null; protein: number | null; steps: number | null; sessions: number | null; why: string }
  | { type: "remember"; note: string }
);

// ---------------- turning a proposal into a plan change ----------------
/** 5 kg steps for a legs session, 2.5 kg otherwise, as the plan's rule says. */
function toExercise(e: ProposedExercise, session: string): Exercise {
  const legs = Store.basePlan()?.sessions.find((x) => x.key === session)?.legs;
  return { name: e.name.trim(), sets: e.sets, min: e.min, max: e.max, unit: e.unit, load: e.load, inc: e.load === "none" ? 0 : legs && e.load === "kg" ? 5 : 2.5, ...(e.per_side ? { perSide: true } : {}) };
}
export function changeFrom(a: ChatAction): { body: ChangeBody; from: string; to: string | null } | null {
  if (a.type === "set_targets") {
    const fields: Record<string, number> = {};
    if (a.kcal != null) fields.kcal = a.kcal;
    if (a.protein != null) fields.protein = a.protein;
    if (a.steps != null) fields.steps = a.steps;
    if (a.sessions != null) fields.target = a.sessions;
    return { body: { kind: "set_phase", payload: { phase: a.phase, fields } }, from: todayDate(), to: null };
  }
  if (a.type !== "swap_exercise" && a.type !== "add_exercise" && a.type !== "remove_exercise") return null;
  const when = { from: a.from, to: a.only_that_day ? a.from : null };
  if (a.type === "add_exercise") return { body: { kind: "add_exercise", payload: { session: a.session, id: "added-" + a.id.slice(0, 8), exercise: toExercise(a.exercise, a.session) } }, ...when };
  const [session, item] = a.target.split("/");
  if (a.type === "remove_exercise") return { body: { kind: "remove_exercise", payload: { session, item } }, ...when };
  return { body: { kind: "set_exercise", payload: { session, item, exercise: toExercise(a.exercise, session) } }, ...when };
}

/** Why a proposal can't be carried out, or null. */
export function actionProblem(a: ChatAction): string | null {
  if ("from" in a && !isDate(a.from)) return "The start date doesn't make sense.";
  const c = changeFrom(a);
  if (c) return Store.changeBlocked(c.body, c.from);
  if (a.type === "log_workout") {
    if (!isDate(a.date) || a.date > todayDate()) return "The date must be today or earlier.";
    if (!Store.sessionByKey(a.session + "@" + a.date)) return "That session isn't in your plan.";
    if (a.exercises.some((x) => !x.name.trim() || !x.sets.length || x.sets.length > 20)) return "One of the exercises has no sets.";
    const whole = (n: number | null) => n == null || (Number.isInteger(n) && n >= 0 && n < 100000);
    if (!whole(a.minutes) || a.exercises.some((x) => x.sets.some((q) => !whole(q.reps) || !whole(q.seconds) || (q.weight_kg != null && !(q.weight_kg >= 0 && q.weight_kg < 1000))))) return "One of the numbers doesn't make sense.";
  }
  if (a.type === "log_bodyweight") {
    if (!isDate(a.date) || a.date > todayDate()) return "The date must be today or earlier.";
    if (!(a.kg > 30 && a.kg < 300)) return "That weight doesn't look right.";
  }
  if (a.type === "remember" && !a.note.trim()) return "There's nothing to remember.";
  return null;
}

/** Do it. Only ever called from the confirm button. */
export function carryOut(a: ChatAction): void {
  const bad = actionProblem(a);
  if (bad) throw new Error(bad);
  const c = changeFrom(a);
  if (c) Store.changePlan(c.body, c.from, c.to, "chat");
  else if (a.type === "log_workout") Store.logFromChat(a);
  else if (a.type === "log_bodyweight") Store.logBodyweight(a.date, String(a.kg));
  else if (a.type === "remember") Store.setCoachNotes((Store.coachNotes().trim() + "\n" + a.note.trim()).trim());
}

export interface ActionText { title: string; lines: string[]; confirm: string; done: string }
export function describeAction(a: ChatAction): ActionText {
  const today = todayDate();
  if (a.type === "log_workout") {
    const s = Store.basePlan()?.sessions.find((x) => x.key === a.session);
    const existing = Store.sessionByKey(a.session + "@" + a.date);
    const lines = a.exercises.map((x) => {
      const item = existing?.snapshot?.items.find((i) => i.name.toLowerCase() === x.name.toLowerCase());
      const grind = x.sets.map((q, i) => (q.effort === "grind" ? i + 1 : 0)).filter(Boolean);
      return x.name + ": " + setsText(x.sets.map((q) => ({ weight: q.weight_kg, amount: q.reps ?? q.seconds, effort: q.effort })), item?.load || "kg") + (grind.length ? " (set " + grind.join(", ") + " a grind)" : "") + (item ? "" : " (extra)");
    });
    const facts = [a.minutes != null ? a.minutes + " min" : "", a.effort || ""].filter(Boolean).join(", ");
    if (facts) lines.push(facts);
    if (a.notes.trim()) lines.push("“" + a.notes.trim() + "”");
    return { title: "Log " + (s?.name || a.session) + ", " + relativeDate(a.date, today), lines: lines.concat(a.finished ? "Marks the session finished" : []), confirm: "Log it", done: "Logged" };
  }
  if (a.type === "log_bodyweight") return { title: "Log weight, " + relativeDate(a.date, today), lines: [num(a.kg) + " kg"], confirm: "Log it", done: "Logged" };
  if (a.type === "remember") return { title: "Remember this about you", lines: [a.note], confirm: "Save note", done: "Saved to About you" };
  const c = changeFrom(a)!;
  const plan = Store.planOn(c.from) || Store.basePlan();
  const when = a.type === "set_targets" ? "From today" : c.to ? "Just " + relativeDate(c.from, today) : "From " + relativeDate(c.from, today) + " onwards";
  return { title: "Change your plan", lines: [plan ? describeChange(plan, c.body) : "", when, a.why].filter(Boolean), confirm: "Make the change", done: "Plan changed. You can undo it on the Plan screen." };
}

// ---------------- what the coach is told ----------------
export interface Catalogue { sessions: string[]; targets: string[]; phases: string[] }
export function buildCatalogue(): Catalogue {
  const today = todayDate(), plan = Store.planOn(today);
  if (!plan) return { sessions: [], targets: [], phases: [] };
  return {
    sessions: plan.sessions.map((s) => s.key),
    targets: plan.sessions.flatMap((s) => (snapshotOf(plan, s.key, today)?.items || []).map((i) => s.key + "/" + i.id)),
    phases: plan.phases.map((f) => f.id),
  };
}

export function buildContext(withIds = true): string {
  const today = todayDate(), plan = Store.planOn(today), L: string[] = [];
  L.push("Today is " + longDate(today) + " (" + today + ").");
  if (plan) {
    const f = phaseOn(plan, today), b = blockOn(plan, today), done = Store.finished();
    L.push("", "## Plan: " + plan.name + " (" + plan.startsOn + " to " + plan.endsOn + ")", "Goal: " + plan.goal);
    if (f && b) {
      L.push("Now: week " + weekOn(plan, today) + ", phase " + f.name + (withIds ? " [" + f.id + "]" : "") + " until " + f.to + ". Aim: " + f.aim + ".",
        "Daily targets: " + f.kcal + " kcal" + (f.kcalNote ? " (" + f.kcalNote + ")" : "") + ", " + f.protein + " g protein, " + f.steps + " steps.",
        "This block (" + b.from + " to " + b.to + "): " + done.filter((d) => d.date >= b.from && d.date <= b.to).length + " sessions done, target " + b.target + ", minimum " + b.floor + ".");
      const sg = Store.suggestion(today);
      if (sg) L.push("App's suggestion today: " + (plan.sessions.find((s) => s.key === sg.key)?.name || "nothing required") + ". " + sg.reason);
    }
    L.push("Phases: " + plan.phases.map((x) => x.name + (withIds ? " [" + x.id + "]" : "") + " " + x.from + "–" + x.to).join("; "));
    const next = plan.checkins.find((c) => c.date >= today);
    if (next) L.push("Next check-in: " + next.date + ": " + next.items.join(", "));
    L.push("Rules: " + plan.rules.join(" "));
    L.push("", "## Sessions as planned today");
    for (const s of plan.sessions) {
      const snap = snapshotOf(plan, s.key, today)!;
      L.push("### " + s.name + (withIds ? " [" + s.key + "]" : "") + ", " + s.minutes + " min, " + (s.perBlock ? s.perBlock + " a fortnight" : "optional") + (snap.stage ? ", stage: " + snap.stage : ""));
      for (const i of snap.items) {
        const last = Store.lastTime(i.name, null, today);
        L.push("- " + i.name + (withIds ? " [" + s.key + "/" + i.id + "]" : "") + " " + schemeText(i) + (last ? "; last " + last.date + ": " + setsText(last.sets, i.load) : ""));
      }
    }
    const live = Store.planChanges().filter((c) => !c.undoneAt).slice(0, 15);
    if (live.length) L.push("", "## Changes made to the plan", ...live.map((c) => "- from " + c.from + (c.to ? " (that day only)" : "") + ": " + c.summary));
  }
  const w = Store.weighIns();
  if (w.length) {
    const now = weekAverage(w, today), before = weekAverage(w, addDays(today, -7));
    L.push("", "## Weight", "Last weigh-ins: " + w.slice(0, 10).map((x) => x.date + " " + num(x.kg)).join(", "),
      "7-day average: " + (now ? now.avg.toFixed(1) : "none") + " kg; the week before: " + (before ? before.avg.toFixed(1) + " kg" : "none"));
  }
  const best = Store.bestLifts();
  const lifts = Store.LIFTS.filter((l) => best[l.key]).map((l) => l.name + " " + num(best[l.key]!.kg) + " kg (" + best[l.key]!.recordedAt.slice(0, 10) + ")");
  if (lifts.length) L.push("", "Saved best lifts (1-rep max): " + lifts.join(", "));
  if (Store.coachNotes().trim()) L.push("", "## About the person (their own notes)", Store.coachNotes().trim().slice(0, 4000));

  const recent = Store.workoutsNewestFirst().filter((x) => Store.hasContent(x) && !x.legacy).slice(0, 14);
  L.push("", "## Recent sessions (newest first)");
  if (!recent.length) L.push("None logged on this plan yet.");
  for (const x of recent) {
    L.push("- " + dayDate(x.date) + " (" + x.date + ") " + x.title + (x.completed ? "" : " (not finished)") + (x.minutes ? ", " + x.minutes + " min" : "") + (x.effort ? ", felt " + x.effort : "") + (x.notes ? ", note: " + JSON.stringify(x.notes.slice(0, 400)) : ""));
    const names = Array.from(new Set(Store.workoutSets(x.key).filter((e) => e.done).map((e) => e.exercise)));
    for (const n of names) L.push("  - " + n + ": " + setsText(Store.loggedSets(x, n), x.snapshot?.items.find((i) => i.name === n)?.load || "kg"));
  }
  return L.join("\n");
}

/** What happened to the last few cards, so the coach knows what you accepted. */
export function recentDecisions(messages: Store.ChatMessage[]): string {
  const acts = messages.slice(-12).flatMap((m) => m.actions);
  return acts.length ? "\n\n## Cards you proposed recently\n" + acts.slice(-8).map((a) => { const d = describeAction(a); return "- " + d.title + ": " + d.lines.join("; ") + " → " + (a.status === "proposed" ? "not answered yet" : a.status); }).join("\n") : "";
}
