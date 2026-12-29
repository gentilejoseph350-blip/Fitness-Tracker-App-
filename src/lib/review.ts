/* review.ts — the weekly check-in's one suggestion. Plain rules, no AI, so it costs nothing and
   works with no signal. Your health comes first, then a missed week, then how fast your weight
   is moving, recovery, stuck lifts and food. Nothing here changes anything: each suggestion
   lists what you can choose, and data/review.ts does it once you've tapped. Pure functions. */
import { addDays, dayDate, relativeDate, weekday } from "./dates";
import { KCAL_MAX, KCAL_MIN } from "./plan";

export interface StuckLift { name: string; session: string; sessionName: string; item: string; at: string; weeks: number; min: number; max: number }
/** The id when there's nothing logged to go by. */
export const BLANK = "blank";
/** What the rules look at. null = not known, and a rule that needs it is skipped. */
export interface WeekFacts {
  week: string; today: string;                                    // that week's Monday, and today
  plan: boolean; endsOn: string | null; started: boolean;         // started = anything at all logged since the plan began
  sessions: number; aim: number; floor: number; missed: number;   // aim and floor = the plan's sessions for that week, and its minimum; missed = weeks in a row with next to nothing, this one included
  kg: number | null; kg2: number | null; kg3: number | null;      // 7-day average then, 2 weeks before and 3 weeks before
  goalKg: number | null;
  food: { days: number; kcal: number; protein: number } | null;   // averages over days that were fully logged
  targets: { kcal: number; protein: number; steps: number } | null;
  usesFood: boolean;
  sleep: number | null; nights: number; hr: number | null; hrUsual: number | null; hrv: number | null; hrvUsual: number | null;
  hardWeeks: number; grind: number;                               // weeks in a row of full training; share of sets that were a grind
  stuck: StuckLift[];
  pressure: { level: "high" | "very_high"; text: string } | null;
  /** This part of the plan is for holding your weight, not changing it. */
  hold?: boolean;
  /** The last time the calorie target changed: how many days ago, and by how much. */
  kcalMoved?: { days: number; by: number } | null;
  /** The plan's next change to it: how many days away, and by how much. */
  kcalNext?: { days: number; by: number } | null;
}

export type Do =
  | { what: "push_back"; days: number }
  | { what: "lighter_week" }
  | { what: "targets"; fields: { kcal?: number; steps?: number } }
  | { what: "reps"; session: string; item: string; min: number; max: number }
  | { what: "go"; href: string }
  | { what: "nothing" };
export interface Choice { label: string; note?: string; do: Do }
export interface Advice { id: string; title: string; why: string; choices: Choice[] }

const n0 = (x: number) => Math.round(x).toLocaleString("en-GB");
const kgText = (x: number) => String(Math.round(Math.abs(x) * 10) / 10) + " kg";
const LEAVE: Choice = { label: "Leave the plan as it is", do: { what: "nothing" } };
const about = (n: number) => { const lo = Math.floor(n), hi = Math.ceil(n); return lo === hi ? String(n) : lo + " or " + hi; };
/** "7 h 5 min" */
const sleepText = (h: number) => { const m = Math.round(h * 60); return Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : ""); };

/** Next to nothing done, in a week that asked for at least two sessions. */
export const isMissed = (sessions: number, aim: number) => aim >= 2 && sessions <= aim * 0.25;
/** Losing weight, and by how much a week, over the last two weeks. */
const losing = (f: WeekFacts) => (f.kg != null && f.kg2 != null ? (f.kg2 - f.kg) / 2 : null);
const cutting = (f: WeekFacts) => f.goalKg != null && f.kg != null && f.kg - f.goalKg > 1;

/** A calorie target needs two weeks before your weight can say whether it's right, so it's left alone until then. */
const settling = (f: WeekFacts) => !!f.kcalMoved && f.kcalMoved.days < 14;
/** The plan's already about to lower it, so there's no need to do it twice. */
const dropComing = (f: WeekFacts) => !!f.kcalNext && f.kcalNext.days <= 14 && f.kcalNext.by < 0;

/** Faster than about 1% of your weight a week costs muscle. */
function tooFast(f: WeekFacts): Advice | null {
  const rate = losing(f);
  if (rate == null || rate <= f.kg! * 0.01 || (settling(f) && f.kcalMoved!.by > 0)) return null;
  const why = "You've lost about " + kgText(rate) + " a week for two weeks. Much faster than " + kgText(f.kg! * 0.0075) + " a week, and you lose muscle as well as fat.";
  if (f.targets && f.food && f.food.days >= 4 && f.food.kcal < f.targets.kcal - 150) return { id: "too_fast", title: "Eat up to your target", why: why + " You averaged " + n0(f.food.kcal) + " kcal, and your target is " + n0(f.targets.kcal) + ".", choices: [{ label: "Open Food", do: { what: "go", href: "#/food" } }] };
  if (!f.targets || f.targets.kcal + 200 > KCAL_MAX) return { id: "too_fast", title: "Eat a bit more", why, choices: [{ label: "Open Food", do: { what: "go", href: "#/food" } }] };
  return { id: "too_fast", title: "Eat a bit more", why, choices: [{ label: "Add 200 kcal a day", note: "Your target goes from " + n0(f.targets.kcal) + " to " + n0(f.targets.kcal + 200) + " for the rest of this phase.", do: { what: "targets", fields: { kcal: f.targets.kcal + 200 } } }, LEAVE] };
}
/** Three weeks of nothing on the scales, when it's meant to be moving. */
function flat(f: WeekFacts): Advice | null {
  if (f.kg == null || f.kg3 == null || f.goalKg == null || !f.targets || !f.plan || f.hold || settling(f)) return null;
  const down = f.kg - f.goalKg > 1, up = f.goalKg - f.kg > 1, moved = f.kg3 - f.kg;
  if ((!(down && moved < 0.3) && !(up && moved > -0.1)) || (down && dropComing(f))) return null;
  const flat = "Your weight has " + (Math.abs(moved) < 0.3 ? "barely moved" : "gone " + (moved > 0 ? "down " : "up ") + kgText(moved)) + " in three weeks, and your goal is " + kgText(f.goalKg) + ".";
  if (!f.food || f.food.days < 4) return { id: "log_food", title: "Log your food on more days", why: flat + " With at least 4 full days logged a week, the app can tell whether your calories need to change.", choices: [{ label: "Open Food", do: { what: "go", href: "#/food" } }] };
  if (down && f.food.kcal > f.targets.kcal + 100) return { id: "over", title: "Stick to your calories first", why: flat + " You averaged " + n0(f.food.kcal) + " kcal against a target of " + n0(f.targets.kcal) + ", so the target may be fine as it is.", choices: [{ label: "Open Food", do: { what: "go", href: "#/food" } }] };
  if (up && f.food.kcal < f.targets.kcal - 100) return { id: "under", title: "Eat up to your target first", why: flat + " You averaged " + n0(f.food.kcal) + " kcal against a target of " + n0(f.targets.kcal) + ".", choices: [{ label: "Open Food", do: { what: "go", href: "#/food" } }] };
  const to = f.targets.kcal + (down ? -150 : 150), steps = Math.round((f.targets.steps + 1500) / 500) * 500, choices: Choice[] = [];
  const walk: Choice[] = down && f.targets.steps && steps <= 16000 ? [{ label: "Walk more instead", note: "Your step target goes from " + n0(f.targets.steps) + " to " + n0(steps) + ".", do: { what: "targets", fields: { steps } } }] : [];
  // Already eating well under it: a lower target would change nothing, and nobody needs pushing lower.
  if (down && f.food.kcal < f.targets.kcal - 150) return { id: "log_all", title: "Log everything for a week first", why: flat + " You logged about " + n0(f.food.kcal) + " kcal a day, already under your target of " + n0(f.targets.kcal) + ", so a lower target wouldn't help. Oil, sauces, milk and drinks are the easy ones to miss.", choices: [{ label: "Open Food", do: { what: "go", href: "#/food" } }, ...walk.map((w) => ({ ...w, label: "Walk more too" })), LEAVE] };
  if (to >= KCAL_MIN && to <= KCAL_MAX) choices.push({ label: (down ? "Take off" : "Add") + " 150 kcal a day", note: "Your target goes from " + n0(f.targets.kcal) + " to " + n0(to) + " for the rest of this phase.", do: { what: "targets", fields: { kcal: to } } });
  choices.push(...walk);
  return { id: "flat", title: down ? "Nudge things along" : "Eat a bit more", why: flat + (down ? " A small change is enough." : ""), choices: [...choices, LEAVE] };
}
/** What to do about the calorie target itself, if anything, for the page that explains it. */
export function targetAdvice(f: WeekFacts): Advice | null { const a = tooFast(f) || flat(f); return a?.choices.some((c) => c.do.what === "targets") ? a : null; }

/** The rules, most important first. Each gives its suggestion, or null when it doesn't apply. */
const RULES: ((f: WeekFacts) => Advice | null)[] = [
  // Health comes before training.
  (f) => f.pressure && (f.pressure.level === "very_high"
    ? { id: "pressure", title: "Get your blood pressure checked", why: "Your latest reading was " + f.pressure.text + ", which is very high. Sit quietly for 5 minutes and take it again. If it's still 180/120 or more, get medical help today: ring your GP, or 111 if they're closed. Leave hard training until you've been seen.", choices: [{ label: "See my readings", do: { what: "go", href: "#/body" } }] }
    : { id: "pressure", title: "See your GP about your blood pressure", why: "Your readings average " + f.pressure.text + ", which is high for readings taken at home. It isn't a diagnosis. Take your readings with you, and ask about training too.", choices: [{ label: "See my readings", do: { what: "go", href: "#/body" } }] }),

  (f) => {
    if (!f.plan || !f.missed || !f.endsOn) return null;
    const weeks = Math.min(f.missed, 3), days = weeks * 7, never = weeks > 1 && !f.started, ends = (never ? "Your" : "Everything after " + (weeks > 1 ? "them" : "it") + " moves back too, so your") + " plan ends on " + dayDate(addDays(f.endsOn, days)) + " instead.";
    return { id: "missed", title: never ? "Get your plan started" : weeks > 1 ? "Pick it back up" : "Rework the week you missed", why: (never ? "Nothing's been logged since your plan began." : weeks > 1 ? "That's " + (f.missed > 3 ? "more than 3" : weeks) + " quiet weeks. You haven't lost much, and it comes back quickly." : "You did " + (f.sessions || "no") + (f.sessions === 1 ? " session" : " sessions") + " out of about " + about(f.aim) + ". One week does no harm.") + " How do you want to carry on?",
      choices: [{ label: never ? "Move it back " + weeks + " weeks" : weeks > 1 ? "Do the last " + weeks + " weeks again" : "Do that week again", note: ends, do: { what: "push_back", days } }, { label: "Ease back in", note: "Lighter weights and a set fewer for the next 7 days. Your plan's dates stay the same.", do: { what: "lighter_week" } }, LEAVE] };
  },

  tooFast,

  (f) => {
    const short = f.nights >= 4 && f.sleep != null && f.sleep < 6, heart = f.hr != null && f.hrUsual != null && f.hr - f.hrUsual >= 5, low = f.hrv != null && f.hrvUsual != null && f.hrv < f.hrvUsual * 0.88;
    if (!short && !(heart && low)) return null;
    const signs = [short && "you averaged " + sleepText(f.sleep!) + " of sleep", heart && "your resting heart rate was " + Math.round(f.hr! - f.hrUsual!) + " above usual", low && "your heart rate variability was well below usual"].filter(Boolean) as string[];
    const why = (signs.length > 1 ? signs.slice(0, -1).join(", ") + " and " + signs[signs.length - 1] : signs[0]).replace(/^./, (c) => c.toUpperCase()) + ".";
    if (signs.length === 1) return { id: "sleep", title: "Get to bed earlier", why: why + " Under 6 hours makes training and losing fat harder. Try going to bed 30 minutes earlier this week.", choices: f.plan ? [{ label: "Make the next 7 days lighter", note: "Lighter weights and a set fewer.", do: { what: "lighter_week" } }, LEAVE] : [] };
    return { id: "recovery", title: "Take a lighter week", why: why + " That's your body asking for a break. If you feel ill, rest.", choices: f.plan ? [{ label: "Make the next 7 days lighter", note: "Lighter weights and a set fewer.", do: { what: "lighter_week" } }, LEAVE] : [] };
  },

  (f) => {
    const least = Math.floor(f.floor);
    return f.plan && least > 0 && f.sessions < least
      ? { id: "short", title: "Pick your training days now", why: "You did " + f.sessions + (f.sessions === 1 ? " session" : " sessions") + ", and your plan's minimum is " + least + " a week. Decide which days suit " + (addDays(f.week, 6) >= f.today ? "next week" : "this week") + ", and use a short version when you're pushed for time.", choices: [{ label: "Open my plan", do: { what: "go", href: "#/plan" } }] } : null;
  },

  (f) => (f.plan && f.hardWeeks >= 5 && (f.grind >= 0.4 || f.stuck.length > 1)
    ? { id: "deload", title: "Take a lighter week", why: "That's " + f.hardWeeks + " full weeks in a row, and " + (f.grind >= 0.4 ? "a lot of your sets were a grind" : f.stuck.length + " lifts have stopped going up") + ". An easier week now usually means better ones after it.", choices: [{ label: "Make the next 7 days lighter", note: "Lighter weights and a set fewer.", do: { what: "lighter_week" } }, LEAVE] } : null),

  // While you're losing weight, holding a lift is a good result, so it isn't "stuck".
  (f) => {
    const x = f.stuck[0];
    if (!x || (cutting(f) && (losing(f) || 0) > 0.15)) return null;
    const [min, max] = x.max <= 8 ? [8, 10] : [5, 7];
    return { id: "stuck", title: "Change the reps on " + x.name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()), why: "It's been stuck at " + x.at + " for " + x.weeks + " weeks. A different rep range often gets a lift moving again.",
      choices: [{ label: "Switch to " + min + "–" + max + " reps", note: "From your next " + x.sessionName + ". The app works out a weight to start at.", do: { what: "reps", session: x.session, item: x.item, min, max } }, LEAVE] };
  },

  (f) => (f.targets && f.food && f.food.days >= 4 && f.food.protein < f.targets.protein * 0.8
    ? { id: "protein", title: "Get your protein up", why: "You averaged " + n0(f.food.protein) + " g a day, and your target is " + n0(f.targets.protein) + " g. It's what keeps muscle on while your weight changes.", choices: [{ label: "Open Food", do: { what: "go", href: "#/food" } }] } : null),

  flat,

  (f) => (f.targets && f.usesFood && (!f.food || f.food.days < 4)
    ? { id: "log_food", title: "Log your food on more days", why: "You logged " + (f.food?.days || "no") + " full " + (f.food?.days === 1 ? "day" : "days") + ". With 4 or more, the app can tell you whether your calories are right.", choices: [{ label: "Open Food", do: { what: "go", href: "#/food" } }] } : null),
];
/** Always gives exactly one thing. */
export function advise(f: WeekFacts): Advice {
  for (const rule of RULES) { const a = rule(f); if (a) return a; }
  if (!f.sessions && !f.food && f.kg == null && f.sleep == null) return { id: BLANK, title: "Nothing to go on yet", why: "Nothing was logged that week. Log some sessions, food or weigh-ins, and this is where you'll see what changed and what to do about it.", choices: [] };
  const rate = losing(f), held = f.stuck[0], good = [f.aim > 0 && f.sessions >= Math.floor(f.aim) && "you trained as much as your plan asks", rate != null && cutting(f) && rate > 0.15 && "your weight is coming down at a good pace", f.targets && f.food && f.food.days >= 4 && f.food.protein >= f.targets.protein * 0.9 && "your protein is on target", held && cutting(f) && "you're holding " + held.at + " on " + held.name.toLowerCase() + " while losing weight"].filter(Boolean) as string[];
  return { id: "carry_on", title: "Carry on as you are", why: good.length ? ("Nothing needs changing: " + (good.length > 1 ? good.slice(0, -1).join(", ") + " and " + good[good.length - 1] : good[0]) + ".") : "Nothing needs changing this week.", choices: [] };
}

/** Which week to check in on: from Sunday it's the week that's ending, until Wednesday. A week
    you missed stays up until the next one. */
export function weekToReview(today: string, missedLast: boolean): string | null {
  const d = weekday(today), monday = addDays(today, 1 - d);
  return d === 7 ? monday : d <= 3 || missedLast ? addDays(monday, -7) : null;
}

/** Something you wrote that sounds like pain, leaving out "no pain". */
export function soundsSore(note: string): boolean {
  return /\b(pain\w*|hurt\w*|injur\w*|twinge\w*|sprain\w*|strain\w*|tweak\w*|pulled (a|my)|(knee|back|shoulder|elbow|hip|wrist|ankle|neck)s? (is |was |are |felt |feels |still )*(bit |a bit |really |very )*(sore|ach\w*|stiff|bad))\b/i.test(note.replace(/\b(no|without|zero|not|didn'?t|doesn'?t)( more| any| my| the| \w+)? (pain|hurt|ache)\w*/gi, ""));
}

// ---------------- today ----------------
export interface NightFacts { sleep: number | null; hr: number | null; hrUsual: number | null; hrv: number | null; hrvUsual: number | null; hrvStatus?: string }
/** Reasons to go easier today, or null when there aren't enough. */
export function roughNight(f: NightFacts): { why: string; ill: boolean } | null {
  const gap = f.hr != null && f.hrUsual != null ? Math.round(f.hr - f.hrUsual) : 0, low = f.hrvStatus === "low" || f.hrvStatus === "poor" || (f.hrv != null && f.hrvUsual != null && f.hrv < f.hrvUsual * 0.8);
  const short = f.sleep != null && f.sleep < 6, bad = f.sleep != null && f.sleep < 5;
  if (!bad && [short, gap >= 7, low].filter(Boolean).length < 2) return null;
  const signs = [short && "you slept " + sleepText(f.sleep!), gap >= 7 && "your resting heart rate is " + gap + " above usual", low && "your heart rate variability is low"].filter(Boolean) as string[];
  return { why: (signs.length > 1 ? signs.slice(0, -1).join(", ") + " and " + signs[signs.length - 1] : signs[0]).replace(/^./, (c) => c.toUpperCase()) + ".", ill: gap >= 10 };
}
export const sayWeek = (monday: string, today: string) => dayDate(monday).replace(/^\w+ /, "") + " to " + (addDays(monday, 6) === today ? "today" : relativeDate(addDays(monday, 6), today));
