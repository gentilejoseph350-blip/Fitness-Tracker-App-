/* lookup.ts — what the coach can ask to see on top of what it's always told (context.ts): every
   set of one exercise, an old session, a month's food, and so on. The server passes on what it
   asked for, the app answers from the data it already has, and the coach carries on from there.
   Nothing is changed, and nothing is sent that wasn't asked for. */
import * as Garmin from "../data/garmin";
import * as Store from "../data/store";
import { daysIn, metric, METRICS, weekly } from "../data/figures";
import { foodOn } from "../data/foodList";
import { mealName } from "../data/tables";
import { CHECKS, KINDS, resultText } from "../lib/checkins";
import { daysBetween, isDate, localDay, todayDate } from "../lib/dates";
import { totals } from "../lib/food";
import { didIt, everyExercise, fit, foodLine, sessionLines, setsIn, watchText } from "./context";

/** The same list is in server/tools.js. */
export const LOOKS = ["exercise", "sessions", "food", "weight", "watch", "results", "plan_changes", "messages"] as const;
export interface Look { what: (typeof LOOKS)[number]; name: string; from: string; to: string }

const wordsIn = (t: string) => t.toLowerCase().match(/[a-z0-9]+/g) || [];
/** Does it have every word they gave? "bench" finds "Incline bench press". */
const has = (text: string, name: string) => { const all = wordsIn(text).join(" "); return wordsIn(name).every((w) => all.includes(w.replace(/(?<=..)s$/, ""))); };
/** Past this many days the watch's figures come as weekly averages. */
const LONG = 100;

function found(q: Look): string[] {
  const { name, from, to } = q, today = todayDate(), inside = (d: string) => d >= from && d <= to;
  switch (q.what) {
    case "exercise": {
      const all = everyExercise(), same = all.filter((e) => e.name.toLowerCase() === name.toLowerCase()), hits = same.length ? same : all.filter((e) => has(e.name, name));
      if (!hits.length) return ["They've never logged anything called that."];
      return hits.flatMap((e) => {
        const days = e.days.filter((d) => inside(d.date));
        return ["### " + e.name, ...(days.length ? days.map((d) => "- " + d.date + " (" + d.session + "): " + setsIn(d.sets, e.load, e.unit)) : ["Not in those dates."])];
      });
    }
    case "sessions": return Store.workoutsNewestFirst().filter((x) => didIt(x) && inside(x.date) && (!name || has(x.title + " " + Store.exercisesIn(x).join(" "), name))).flatMap(sessionLines);
    case "food": {
      const days = new Set(Store.rows("food").filter((e) => inside(e.date) && (!name || has(e.name + " " + e.brand, name))).map((e) => e.date));
      return Array.from(days).sort().reverse().map((d) => {
        const all = foodOn(d), mine = name ? all.filter((e) => has(e.name + " " + e.brand, name)) : all, t = totals(all);
        return "- " + d + ": " + Array.from(new Set(mine.map((e) => e.meal)), (m) => mealName(m).toLowerCase() + ": " + mine.filter((e) => e.meal === m).map(foodLine).join(", ")).join("; ") + ". Whole day: " + t.kcal + " kcal, " + Math.round(t.protein) + " g protein";
      });
    }
    case "weight": { const w = Store.weighIns(true).filter((x) => inside(x.date)); return w.length ? [w.map((x) => x.date + " " + Math.round(x.kg * 100) / 100).join(", ")] : []; }
    case "watch": {
      if (daysBetween(from, to) <= LONG) return daysIn(from, to < today ? to : today).reverse().flatMap((d) => { const g = Garmin.dayOn(d), t = g ? watchText(g) : ""; return t ? ["- " + d + ": " + t] : []; });
      return METRICS.flatMap((m) => { const w = weekly(from, to < today ? to : today, m.on); return w.length ? ["- " + m.name + ", each week's average, by its Monday: " + w.map((x) => x.date + " " + metric(m.id).text(x.value)).join(", ")] : []; });
    }
    case "results": return KINDS.flatMap((k) => { const mine = Store.checkResults(k, true).filter((c) => inside(c.date) && (!name || has(CHECKS[k].name, name))); return mine.length ? ["- " + CHECKS[k].name + ": " + mine.map((c) => c.date + " " + resultText(c, true) + (c.note ? " (" + c.note + ")" : "")).join("; ")] : []; });
    case "plan_changes": return Store.planChanges().filter((c) => inside(localDay(c.createdAt)) && (!name || has(c.summary, name))).map((c) => "- made on " + localDay(c.createdAt) + ", from " + c.from + (c.to ? " until " + c.to : "") + ": " + c.summary + (c.undoneAt ? " (undone since)" : ""));
    case "messages": return [...Store.chatMessages()].reverse().filter((m) => m.text && inside(localDay(m.createdAt)) && (!name || has(m.text, name))).map((m) => "- " + localDay(m.createdAt) + " " + (m.role === "user" ? "them" : "you") + ": " + m.text.replace(/\s+/g, " ").slice(0, 400));
  }
}

/** Everything it asked for, as text to add to what it's told. `room` = the most characters. */
export function lookUp(asks: Look[], room = 18000): string {
  const today = todayDate(), each = Math.floor(room / Math.max(1, asks.length));
  return asks.map((a) => {
    const q = { ...a, name: a.name.trim(), from: isDate(a.from) ? a.from : "2000-01-01", to: isDate(a.to) ? a.to : today }, span = (isDate(a.from) || isDate(a.to) ? ", " + (isDate(a.from) ? a.from : "the start") + " to " + q.to : "");
    // The watch goes back a year at most, so don't walk through every day since 2000.
    if (q.what === "watch") { const first = Garmin.earliest() || today; if (q.from < first) q.from = first; }
    const lines = LOOKS.includes(q.what) ? found(q) : [];
    return "\n\n## Looked up: " + q.what.replace("_", " ") + (q.name ? " “" + q.name + "”" : "") + span + "\n" + (lines.length ? fit(lines, each, (n) => "(There isn't room for " + n + " more lines. Ask for fewer days to see them.)").join("\n") : "Nothing logged.");
  }).join("");
}
export const lookWords = (a: Look) => ({ exercise: "your " + (a.name || "lifts").toLowerCase(), sessions: "your sessions", food: "your food diary", weight: "your weight", watch: "your watch's figures", results: "your results", plan_changes: "your plan's changes", messages: "what you've said before" })[a.what] || "your history";
