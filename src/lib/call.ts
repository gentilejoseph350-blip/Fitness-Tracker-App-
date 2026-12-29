/* call.ts — the coach's call for today: train, go easy or rest, and why. Plain rules that compare
   last night and your recent training with your own usual. There's no made-up score, and when
   something's missing it says so. It suggests, and "I feel fine" always wins. Pure functions. */
import { hoursText } from "./checkins";

export interface CallFacts {
  /** What the plan suggests for today, if anything. */
  next: { name: string; bonus: boolean } | null;
  /** Why nothing's due, in the plan's own words. */
  nothing: string | null;
  /** Sessions finished today. */
  done: string[];
  week: { done: number; target: number } | null;
  sleep: number | null; sleepUsual: number | null;
  hr: number | null; hrUsual: number | null;
  hrv: number | null; hrvUsual: number | null; hrvStatus?: string;
  /** Days in a row up to yesterday: with any training, and with a hard session. */
  row: number; hard: number;
  /** Something you wrote about pain in the last few days. */
  sore: { title: string; when: string } | null;
  /** Your latest blood pressure was very high. */
  pressure: boolean;
  /** What you've said about today yourself. */
  said: "fine" | "rest" | null;
}
export type CallWord = "train" | "easy" | "rest" | "done";
/** `care` = who to see about it. `offer` = it's a judgement about you, so you can say no. */
export interface Call { word: CallWord; why: string; care: "gp" | "physio" | null; offer: boolean }

/** Signs that you haven't recovered, each compared with your own usual. */
export function signsOf(f: Pick<CallFacts, "sleep" | "sleepUsual" | "hr" | "hrUsual" | "hrv" | "hrvUsual" | "hrvStatus">) {
  const less = f.sleep != null && f.sleepUsual != null ? f.sleepUsual - f.sleep : 0, over = f.hr != null && f.hrUsual != null ? Math.round(f.hr - f.hrUsual) : 0;
  return {
    short: f.sleep != null && (f.sleep < 6 || (less >= 1.5 && f.sleep < 7)), awful: f.sleep != null && f.sleep < 5,
    high: over >= 7, over, low: f.hrvStatus === "low" || f.hrvStatus === "poor" || (f.hrv != null && f.hrvUsual != null && f.hrv < f.hrvUsual * 0.8),
  };
}
const and = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0] || "");
const cap = (t: string) => t.replace(/^./, (c) => c.toUpperCase());

export function callFor(f: CallFacts): Call {
  const s = signsOf(f), n = [s.short, s.high, s.low].filter(Boolean).length;
  const signs = [s.short && "you slept " + hoursText(f.sleep!), s.high && "your resting heart rate is " + s.over + " above your usual", s.low && "your heart rate variability is low"].filter((x): x is string => !!x);
  const run = "you've trained hard " + f.hard + " days in a row", because = (xs: string[]) => cap(and(xs)) + ". ";
  const say = (word: CallWord, why: string, care: Call["care"] = null, offer = false): Call => ({ word, why: why.trim(), care, offer });

  if (f.pressure) return say("rest", "Your last blood pressure reading was very high. Rest, and speak to your GP before you train, or 111 if they're closed.", "gp");
  if (f.done.length) return say("done", and(f.done) + (f.done.length > 1 ? " are" : " is") + " done. " + (f.week && f.week.done >= f.week.target ? "That's your week's target hit too." : "Food and sleep do the rest from here."));
  if (f.said === "rest") return say("rest", "Resting today, your choice. Rest is when your body builds back stronger, and this week's sessions will still be there tomorrow.", null, true);
  if (f.said === "fine") return say("train", "You said you feel fine, so carry on as planned. Stop if anything hurts.");

  if (n >= 2 && s.over >= 10) return say("rest", because(signs) + "If you feel ill, rest today, and ask a pharmacist or your GP if it doesn't pass.", "gp", true);
  if (n >= 1 && f.hard >= 3 && (n >= 2 || f.hard >= 4)) return say("rest", because([run, ...signs]) + "A rest day might do you more good than another session.", null, true);
  if (f.row >= 6) return say("rest", "You've trained " + f.row + " days in a row. A day off lets your body catch up, and you won't lose anything by taking it.", null, true);
  if (f.sore) return say(f.next ? "easy" : "rest", "You wrote that something hurt after " + f.sore.title + " " + f.sore.when + ". Leave out anything that brings it on, and see a physio or GP if it isn't settling.", "physio", true);
  const next = f.next && !f.next.bonus;
  if (n >= 2 || s.awful) return say(next ? "easy" : "rest", because(signs) + (next ? "A lighter session might suit you better today." : "A good day to rest."), null, !!next);
  if (next && ((n >= 1 && f.hard >= 3) || f.hard >= 5)) return say("easy", because([run, ...signs]) + "A lighter session might suit you better today.", null, true);

  if (!next) return say("rest", f.nothing || (f.week && f.week.done >= f.week.target ? "You've done your " + f.week.target + " for the week. Rest, or do a bonus one if you fancy it." : "Nothing has to be done today."));
  return say("train", nightText(f) + " " + weekText(f.week));
}
/** Last night in one sentence, whatever there is of it. */
export function nightText(f: Pick<CallFacts, "sleep" | "sleepUsual" | "hr" | "hrUsual" | "hrv" | "hrvUsual" | "hrvStatus">): string {
  const s = signsOf(f), one = s.short || s.high || s.low, heart = f.hr != null && f.hrUsual != null, slept = f.sleep != null ? "you slept " + hoursText(f.sleep) : "";
  if (f.sleep == null && f.hr == null) return "There's no sleep or heart rate for last night, so this goes by your training.";
  if (one) return cap(and([slept, s.high ? "your resting heart rate is " + s.over + " above your usual" : "", s.low ? "your heart rate variability is low" : ""].filter(Boolean))) + ", but nothing else says to hold back.";
  if (slept && heart) return cap(slept) + " and your resting heart rate is normal for you.";
  return slept ? cap(slept) + "." : heart ? "Your resting heart rate is normal for you. There's no sleep for last night." : "There isn't enough yet to know what's usual for you, so this goes by your training.";
}
function weekText(w: CallFacts["week"]): string {
  if (!w || !w.target) return "";
  const left = w.target - w.done;
  return !w.done ? "This would be your first session of the week." : left === 1 ? "One more hits your target for the week." : "You've done " + w.done + " of " + w.target + " this week.";
}

/** Under the week's row of days: what's left, never a telling-off. `days` = days left you could still train on. */
export function weekLine(done: number, w: { target: number; floor: number }, days: number): string {
  const left = w.target - done, toFloor = w.floor - done, d = days + (days === 1 ? " day" : " days") + " left";
  if (left <= 0) return "Target hit. Anything more is a bonus.";
  if (!days) return done >= w.floor && w.floor ? "Past your minimum of " + w.floor + ". A new week starts tomorrow." : "A new week starts tomorrow.";
  if (left <= days) return left + " to go, with " + d + ".";
  return toFloor <= 0 ? "Past your minimum of " + w.floor + ", with " + d + "." : toFloor <= days ? "Aim for your minimum of " + w.floor + ": " + toFloor + " more, with " + d + "." : "Even one more counts, with " + d + ".";
}
