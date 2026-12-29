/* calories.ts — why your calorie target is what it is: what your weight was doing when it changed,
   what it's done since, and why it's about to change. It never argues for eating very little.
   data/eating.ts gathers the facts. Pure functions. */
import { dayDate, relativeDate } from "./dates";

export type Purpose = "lose" | "hold" | "gain";
/** What a part of the plan is for: from its own words, or from your goal weight if it doesn't say. */
export function purposeOf(phase: { name: string; aim: string }, kg: number | null, goalKg: number | null): Purpose | null {
  const t = phase.name + ". " + phase.aim;
  if (/\b(lose|losing|cut|cutting|fat loss|weight loss|slim\w*)\b/i.test(t)) return "lose";
  if (/\b(gain|gaining|bulk|bulking|(build|building|add|adding) (size|muscle|mass|weight))\b/i.test(t)) return "gain";
  if (/\b(hold|holding|maintain\w*|maintenance|keep(ing)? your weight|stay(ing)? the same|tick(ing)? over|enjoy|holiday|christmas|reset|deload)\b/i.test(t)) return "hold";
  if (kg == null || goalKg == null) return null;
  return kg - goalKg > 1 ? "lose" : goalKg - kg > 1 ? "gain" : "hold";
}

/** Two 7-day averages, and how many weeks apart they are. */
export interface Trend { kg: number; was: number; weeks: number }
/** Kilos a week. Minus is going down. */
export const aWeek = (t: Trend) => (t.kg - t.was) / t.weeks;
/** Slower than this is the scales jumping about, not a change. */
export const STEADY = 0.1;
/** Losing more than 1% of your weight a week costs muscle. */
export const tooFast = (t: Trend) => -aWeek(t) > t.kg * 0.01;
/** A kilo of body fat holds about this many calories. */
const KCAL_A_KG = 7700;
/** What you use in a day, from what you ate and how your weight moved. Null if it comes out silly. */
export function usedADay(eaten: number, t: Trend): number | null { const n = Math.round((eaten - (aWeek(t) * KCAL_A_KG) / 7) / 50) * 50; return n >= 1500 && n <= 5000 ? n : null; }

const n0 = (x: number) => Math.round(x).toLocaleString("en-GB");
const tenth = (x: number) => String(Math.max(0.1, Math.round(Math.abs(x) * 10) / 10)) + " kg";
export const paceText = (t: Trend) => "about " + tenth(aWeek(t)) + " a week";
const at = (t: Trend) => "about " + (Math.round(t.kg * 10) / 10).toFixed(1) + " kg";

export interface TargetFacts {
  today: string; kcal: number; /** The plan gives it as an average for the week. */ average: boolean; purpose: Purpose | null;
  /** The last time it changed: `phase` is the part of the plan that started that day, or null if you changed it. */
  moved: { on: string; was: number; days: number; phase: string | null } | null;
  /** The next change in the plan, if it's coming up. */
  next: { on: string; kcal: number; phase: string; purpose: Purpose | null } | null;
  /** Your weight in the weeks up to the last change, since then, and lately. */
  before: Trend | null; since: Trend | null; now: Trend | null;
  /** What you ate a day over the same weeks as `now`, if enough of it was logged. */
  eaten: number | null;
}
const FOR: Record<Purpose, string> = { lose: "This part of your plan is for losing weight slowly.", hold: "This part of your plan is for holding your weight.", gain: "This part of your plan is for gaining weight slowly." };

/** What it's doing to your weight. `kept` = you've been eating about that much, so it can take the credit. */
function doing(t: Trend, purpose: Purpose | null, kept: boolean): string {
  const w = aWeek(t);
  if (tooFast(t)) return "you've been losing " + paceText(t) + ", which is faster than you need to.";
  if (Math.abs(w) < STEADY) return "your weight has stayed at " + at(t) + (purpose === "hold" ? ", which is the idea." : ".");
  if (w < 0) return "you've lost " + paceText(t) + (purpose === "lose" && kept ? ", so it's doing its job." : ".");
  return "your weight has gone up " + paceText(t) + (purpose === "gain" && kept ? ", so it's doing its job." : ".");
}
/** Why it changed, going by what your weight was doing until then. */
function because(t: Trend | null, down: boolean, purpose: Purpose | null): string {
  if (!t) return "There weren't enough weigh-ins before that to say what your weight was doing.";
  const w = aWeek(t);
  if (down) return tooFast(t) ? "You were already losing " + paceText(t) + ", which is plenty, so keep an eye on it."
    : Math.abs(w) < STEADY ? "Your weight had stayed at " + at(t) + ", so eating a bit less is what gets it moving."
    : w < 0 ? "You were already losing " + paceText(t) + ". A lighter body uses a bit less, so a lower target keeps that going."
    : "Your weight had been going up " + paceText(t) + ", and eating a bit less turns that round.";
  return tooFast(t) ? "You'd been losing " + paceText(t) + ", and that fast costs you muscle."
    : Math.abs(w) < STEADY ? "Your weight had stayed at " + at(t) + (purpose === "gain" ? ", so eating more is what builds it up." : ".")
    : w < 0 ? "You'd been losing " + paceText(t) + ", and eating a bit more " + (purpose === "lose" ? "makes that easier to keep up." : "lets your weight settle.")
    : "Your weight had already been going up " + paceText(t) + ", so keep an eye on it.";
}
/** Why it's about to change, going by what your weight is doing now. */
function ahead(f: TargetFacts): string {
  const x = f.next!, less = f.kcal - x.kcal, t = f.now, w = t && aWeek(t), size = Math.abs(less) >= 110 ? " " + n0(Math.abs(less)) + " kcal a day is about " + tenth((less * 7) / KCAL_A_KG) + " a week." : "";
  if (less > 0) return !t ? "Eating a bit less is what brings your weight down." + size + " A few weigh-ins a week until then will show how much you need it."
    : tooFast(t) ? "You're already losing " + paceText(t) + ". If that's still true by then, stay on " + n0(f.kcal) + " instead."
    : w! <= -STEADY ? "You're already losing " + paceText(t) + ". A lighter body uses a bit less, so this keeps it going."
    : "Your weight is " + (w! >= STEADY ? "going up a little" : "steady at " + at(t)) + " now, so eating a bit less is what gets it moving." + size;
  return x.purpose === "hold" ? "That's to hold your weight where it is by then." : x.purpose === "gain" ? "Eating a bit more is what builds you up." + size : "That gives you a bit more to train and recover on.";
}

/** Your target and the reasons for it, in a few plain lines. */
export function explain(f: TargetFacts): { title: string; lines: string[] } {
  const m = f.moved, lines: string[] = [], off = f.eaten == null ? 0 : f.eaten - f.kcal, close = Math.abs(off) <= Math.max(150, f.kcal * 0.07), kept = f.eaten != null && close;
  if (!m) lines.push("It's been the same since your plan started. " + (f.purpose ? FOR[f.purpose] : "") + (f.now ? " So far " + doing(f.now, f.purpose, kept) : " Weigh in a few times a week and this will show what it's doing."));
  else {
    lines.push("It went " + (f.kcal < m.was ? "down" : "up") + " from " + n0(m.was) + " " + (m.days < 2 ? relativeDate(m.on, f.today) : "on " + dayDate(m.on)) + ", when " + (m.phase ? m.phase + " started" : "you changed it") + ". " + because(f.before, f.kcal < m.was, f.purpose));
    if (m.days < 14) lines.push("Give it two weeks before you judge it. Your weight jumps about from day to day, mostly with water.");
    else if (f.since) lines.push("Since then " + doing(f.since, f.purpose, kept));
  }
  if (f.eaten != null && f.now && !(m && m.days < 14)) {
    const used = usedADay(f.eaten, f.now), by = used ? ((used - f.kcal) * 7) / KCAL_A_KG : 0, over = "Over the last " + f.now.weeks + " weeks you've averaged about " + n0(Math.round(f.eaten / 10) * 10) + " kcal a day";
    // Only what you really ate can say what a target does, so eating well over or under it gets said instead.
    if (!close) lines.push(over + ", which is " + n0(Math.round(Math.abs(off) / 50) * 50) + (off < 0
      ? aWeek(f.now) <= -STEADY ? " under it, so your weight may be moving faster than the target alone would do. Eat up to it if you're hungry or tired." : " under it. With your weight staying where it is, some food may not be getting logged."
      : aWeek(f.now) <= -STEADY ? " over it, and you're still losing. So you may not need to eat as little as your target." : " over it, so your weight can't say yet whether the target is right."));
    else if (used) lines.push(over + ". Going by how your weight has moved, that means you use about " + n0(used) + ", so " + n0(f.kcal) + " should " + (Math.abs(by) < STEADY ? "hold you about where you are" : (by > 0 ? "take off" : "put on") + " about " + tenth(by) + " a week") + ". It's an estimate, and only as good as what you log.");
  }
  if (f.next) lines.push("On " + dayDate(f.next.on) + " it goes " + (f.next.kcal < f.kcal ? "down" : "up") + " to " + n0(f.next.kcal) + ", when " + f.next.phase + " starts. " + ahead(f));
  return { title: n0(f.kcal) + " kcal a day" + (f.average ? ", averaged over the week" : ""), lines: lines.map((l) => l.replace(/ {2,}/g, " ").trim()) };
}
/** The news about it for the top of the Food tab, for a week either side of a change. */
export function targetNews(f: Pick<TargetFacts, "today" | "kcal" | "moved" | "next">, nextIn: number | null): string | null {
  if (f.moved && f.moved.days < 7) return "Your target went " + (f.kcal < f.moved.was ? "down" : "up") + " from " + n0(f.moved.was) + " " + (f.moved.days < 2 ? relativeDate(f.moved.on, f.today) : "on " + dayDate(f.moved.on)) + ".";
  return f.next && nextIn != null && nextIn <= 7 ? "Your target goes " + (f.next.kcal < f.kcal ? "down" : "up") + " to " + n0(f.next.kcal) + " " + (nextIn < 2 ? relativeDate(f.next.on, f.today) : "on " + dayDate(f.next.on)) + "." : null;
}
