/* insight.ts — what your own logs say about today and about this week, in the light of your
   training. Every line is worked out from figures you or your watch recorded, so it costs nothing
   and changes as they do. There are no general tips in here. Pure functions: data/insight.ts
   gathers the facts.

   The widgets around it already show last night's sleep, today's food and so on. These say what
   those mean together, and don't read the same figures out again. */
import { hoursText } from "./checkins";
import { dayDate, shortDate } from "./dates";

export type InsightArea = "train" | "food" | "rest" | "body";
/** A small picture of the last seven days. `line` = your usual, and `lit` = the days you trained. */
export interface Bars { days: string[]; values: (number | null)[]; line: number | null; lit: boolean[]; say: string }
export interface Insight { id: string; area: InsightArea; title: string; text: string; href: string; bars?: Bars }

export interface Night { date: string; hours: number | null; trained: boolean }
export interface PhaseNote { name: string; weeksLeft: number; day: number; aim: string; before: { name: string; kcal: number; target: string } | null; kcal: number; /** Sessions a week, in words: "5", or "2 or 3". */ target: string; next: { name: string; from: string; kcal: number; target: string } | null }
export interface InsightFacts {
  /** Days until your plan starts, and what it starts with. null = under way, over, or no plan. */
  starts: { inDays: number; first: string } | null;
  phase: PhaseNote | null;
  /** What's planned today, and what it works. */
  next: { name: string; type: string; works: string[] } | null;
  /** Finished today. */
  done: { title: string; minutes: number | null; sets: number; works: string[] }[];
  /** The next session after today, if there's another this week. */
  after: { name: string; date: string; works: string[] } | null;
  week: { done: number; target: number; daysLeft: number } | null;
  sleep: number | null; sleepUsual: number | null;
  nights: Night[];
  hr: number | null; hrUsual: number | null;
  /** The main lift in today's session: last time, what to do now, and how last time compared. */
  lift: { name: string; did: string; next: string; up: boolean; change: number | null } | null;
  /** Muscles worked in the last two days, most first. */
  tired: string[];
  /** Big muscles with sets this week, ones with none yet, and the planned session that covers those. */
  worked: string[]; untouched: string[]; covers: { name: string; date: string; muscles: string[] } | null;
  /** Minutes trained this week, and by the same point last week. */
  minutes: { now: number; before: number } | null;
  /** Average protein over the last two weeks of full days, on days you trained and days you didn't. */
  protein: { train: number; rest: number; target: number } | null;
  /** Calories over the last seven full days, against what the plan asks. */
  kcal: { mean: number; target: number; days: number } | null;
  /** Average steps over the last two weeks, the same way. */
  steps: { train: number; rest: number } | null;
  /** The latest VO2 max, if it's from the last week, and how far it's moved since you started. */
  vo2: { now: string; by: number; moved: string } | null;
  /** Kilos a week over the last three, and how many main lifts held or went up over the same time. */
  trend: { aWeek: number; losing: boolean; up: number; lifts: number } | null;
}

const and = (xs: string[]) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0] || "");
const cap = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
/** An exercise's name in the middle of a sentence, leaving names like CrossFit alone. A session keeps its capital, because "it's lower today" doesn't read as a name. */
const low = (t: string) => t.replace(/^[A-Z](?=[a-z]+(\s|$))/, (c) => c.toLowerCase());
const n0 = (x: number) => Math.round(x).toLocaleString("en-GB");
const near = (x: number, to: number) => Math.round(x / to) * to;
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const onDay = (d: string) => WEEKDAY[new Date(d + "T00:00:00Z").getUTCDay()];
const shared = (a: string[], b: string[]) => a.filter((x) => b.includes(x));
const mean = (xs: Night[]) => xs.reduce((a, n) => a + n.hours!, 0) / (xs.length || 1);

function nightBars(f: InsightFacts): Bars | undefined {
  const known = f.nights.filter((n) => n.hours != null);
  return known.length < 3 ? undefined : { days: f.nights.map((n) => n.date), values: f.nights.map((n) => n.hours), line: f.sleepUsual, lit: f.nights.map((n) => n.trained), say: "Sleep, last 7 nights: " + known.map((n) => dayDate(n.date).slice(0, 3) + " " + hoursText(n.hours!)).join(", ") };
}
function list() {
  const out: Insight[] = [];
  return { out, add: (id: string, area: InsightArea, title: string, text: string, href: string, bars?: Bars) => { out.push({ id, area, title, text, href, ...(bars ? { bars } : {}) }); } };
}

/** What's true of today, the one that matters most first. */
export function dayInsights(f: InsightFacts): Insight[] {
  const { out, add } = list(), less = f.sleep != null && f.sleepUsual != null ? f.sleepUsual - f.sleep : null, hard = f.next?.type === "weights" || f.next?.type === "class", name = f.next?.name || "";

  if (f.done.length) {
    const sets = f.done.reduce((n, x) => n + x.sets, 0), works = [...new Set(f.done.flatMap((x) => x.works))].slice(0, 3), again = f.after ? shared(works, f.after.works) : [];
    if (sets && works.length) add("did", "train", "What you did today", n0(sets) + (sets === 1 ? " set" : " sets") + ", most of them for your " + and(works) + "." + (!f.after ? "" : again.length ? " " + f.after.name + " on " + onDay(f.after.date) + " uses your " + and(again) + " again, so eat and sleep well before then." : works.length && f.after.works.length ? " " + f.after.name + " on " + onDay(f.after.date) + " uses different muscles, so these get to recover." : ""), "#/muscles");
    // A class or a swim has no sets to count, so it looks ahead instead.
    else if (f.after?.works.length) add("next_up", "train", "Next up is " + f.after.name, "It's on " + onDay(f.after.date) + " and works your " + and(f.after.works.slice(0, 3)) + ", so go easy on those until then.", "#/plan");
  }
  if (!f.done.length && f.next && less != null && less >= 0.75 && hard) add("short_night", "rest", "A shorter night than usual", "It's " + name + " today, so give yourself a longer warm-up and stop a rep or two before your limit.", "#/progress/recovery", nightBars(f));
  if (!f.done.length && f.next) {
    const same = shared(f.tired, f.next.works).slice(0, 2);
    if (f.lift?.up) add("ready", "train", "Ready for more on " + low(f.lift.name), "You did every rep last time, at " + f.lift.did + ". Today it goes up to " + f.lift.next + ".", "#/lifts");
    if (same.length) add("same_muscles", "train", "The same muscles again", "You worked your " + and(same) + " in the last two days, and " + name + " uses them too. If they're still sore, start lighter and build up.", "#/muscles");
    if (f.lift && !f.lift.up && (f.lift.change || 0) >= 0.005) add("stronger", "train", f.lift.name + " is going up", "Last time was " + f.lift.did + ", stronger than the time before. Match it today and you've held the gain.", "#/lifts");
    if (less != null && less <= -0.5 && hard) add("good_night", "rest", "A good night to train on", "You slept longer than usual, and it's " + name + " today. A good day to push your first exercise.", "#/progress/recovery", nightBars(f));
    if (f.lift && !f.lift.up && (f.lift.change || 0) < 0.005) add("to_beat", "train", "What to beat today", f.lift.name + " was " + f.lift.did + " last time. One more rep on any set is progress.", "#/lifts");
    if (!f.lift && f.next.works.length) add("first", "train", "What today works", name + " is mostly your " + and(f.next.works.slice(0, 3)) + ". Write down what you lift, so there's something to beat next time.", "#/muscles");
  }
  if (!f.done.length && !f.next && !f.starts) {
    const works = f.tired.slice(0, 3);
    if (works.length && f.after) add("repair", "rest", "What today's rest is for", "Your " + and(works) + " did the work in the last two days. They repair today, ready for " + f.after.name + " on " + onDay(f.after.date) + ".", "#/muscles");
    else if (f.week && f.week.target && f.week.done >= f.week.target) add("target", "train", "This week's work is done", "Everything your plan asks for this week is ticked off. Rest easy, or take a walk to stay loose.", "#/plan");
  }
  if (f.hr != null && f.hrUsual != null && f.hrUsual - f.hr >= 3) add("low_hr", "rest", "Your heart is well rested", "Your resting heart rate is a few beats below your usual. That's normally a sign you've recovered well.", "#/progress/recovery");
  if (f.starts) add("starts", "train", f.starts.inDays === 1 ? "Your programme starts tomorrow" : f.starts.inDays + " days until week 1", (f.starts.first ? "First up is " + f.starts.first + ". " : "") + (f.sleepUsual == null ? "If you have a watch, wear it at night until then, so the app knows what's normal for you when you start." : "The app already knows your usual sleep and heart rate, so it can tell from day one when you need to ease off."), "#/plan");
  if (!out.length && less != null) add("sleep", "rest", Math.abs(less) < 0.5 ? "A normal night for you" : less > 0 ? "A shorter night than usual" : "More sleep than usual", f.done.length ? (Math.abs(less) < 0.5 ? "You trained on your usual amount of sleep. The same again tonight helps you recover from it." : less > 0 ? "You trained on less sleep than usual, so an early night would help you recover." : "You trained on a good night's sleep. Another one tonight helps you recover.") : f.next ? "Nothing in it says to change today's " + name + "." : less >= 0.5 ? "With nothing planned today, an early night would put it right." : "Nothing is planned today, so your body gets the full benefit of it.", "#/progress/recovery", nightBars(f));
  return out;
}

/** What's true of this week, or of the last few. */
export function weekInsights(f: InsightFacts): Insight[] {
  const { out, add } = list(), trained = f.nights.filter((n) => n.trained && n.hours != null), others = f.nights.filter((n) => !n.trained && n.hours != null), slept = [...trained, ...others];

  const p = f.phase;
  if (p && p.day <= 7 && p.before) {
    const moved = [p.kcal !== p.before.kcal && "calories go from " + n0(p.before.kcal) + " to " + n0(p.kcal), p.target !== p.before.target && "sessions go from " + p.before.target + " to " + p.target + " a week"].filter((x): x is string => !!x);
    add("new_phase", "train", "You've started " + p.name, (moved.length ? cap(and(moved)) + ". " : "") + (p.aim ? p.aim.replace(/\.?$/, ".") : ""), "#/plan");
  }
  if (p && p.weeksLeft <= 1 && p.next) add("next_phase", "train", "Last week of " + p.name, p.next.name + " starts on " + shortDate(p.next.from) + ", with " + n0(p.next.kcal) + " kcal a day and " + p.next.target + " sessions a week.", "#/plan");
  if (f.trend && f.trend.losing && f.trend.lifts >= 2 && f.trend.aWeek <= -0.15) {
    const { up, lifts } = f.trend;
    if (up >= lifts / 2) add("cut_works", "body", "Lighter, and still strong", "Your weight is coming down while " + (up === lifts ? (lifts === 2 ? "both" : "all " + lifts) + " of your main lifts are" : up + " of your " + lifts + " main lifts " + (up === 1 ? "is" : "are")) + " holding or going up. That's a good sign that most of what's going is fat.", "#/progress/strength");
    else add("cut_costs", "body", "Weight is down, and so are some lifts", "Your weight is coming down, but " + (lifts - up) + " of your " + lifts + " main lifts have slipped. More sleep and hitting your protein are the first things to try.", "#/progress/strength");
  }
  if (f.vo2 && f.vo2.by >= 0.5) add("fitter", "rest", "Your heart and lungs are fitter", "Your watch puts your VO2 max at " + f.vo2.now + ", up " + f.vo2.moved + " since you started. It's how much oxygen your body can use when you work hard.", "#/progress/recovery");
  if (f.untouched.length && f.worked.length) {
    if (f.covers) add("still_to_come", "train", cap(and(f.untouched.slice(0, 2))) + " still to come", "Your " + and(f.worked.slice(0, 3)) + " have had sets this week. " + f.covers.name + " on " + onDay(f.covers.date) + " covers your " + and(f.covers.muscles.slice(0, 3)) + ".", "#/muscles");
    else if (f.week && f.week.daysLeft <= 3) add("untouched", "train", "Not trained yet this week", "Your " + and(f.untouched.slice(0, 2)) + " haven't had any sets since Monday. If you fit in one more session, that would even things up.", "#/muscles");
  } else if (!f.untouched.length && f.worked.length >= 5) add("balanced", "train", "A balanced week", "Every big muscle group has had some work since Monday.", "#/muscles");
  if (f.protein) {
    const { train, rest, target } = f.protein, a = n0(near(train, 5)) + " g on days you train", b = n0(near(rest, 5)) + " g on days you don't";
    if (train - rest >= 20 && rest < target * 0.92) add("protein_rest", "food", "Protein drops on rest days", "You average " + a + " and " + b + ". Your muscles do most of their repair on the days off, so they need it then too.", "#/eating");
    else if (rest - train >= 20 && train < target * 0.92) add("protein_train", "food", "Less protein when you train", "You average " + a + " and " + b + ". Something with protein soon after a session would close most of that.", "#/eating");
    else if (train >= target * 0.95 && rest >= target * 0.95) add("protein_steady", "food", "Protein is steady all week", "You average " + a + " and " + b + ". That's right where your plan wants it.", "#/eating");
  }
  if (trained.length >= 2 && others.length >= 2 && Math.abs(mean(trained) - mean(others)) >= 0.6) {
    const more = mean(trained) > mean(others), by = hoursText(Math.abs(mean(trained) - mean(others)));
    add("sleep_split", "rest", more ? "You train on your better nights" : "Less sleep before you train", "Over the last week you slept about " + by + (more ? " more" : " less") + " before the days you trained than before the others." + (more ? "" : " An earlier night before a session is an easy win."), "#/progress/recovery", nightBars(f));
  }
  if (f.minutes && f.minutes.before >= 30 && Math.abs(f.minutes.now - f.minutes.before) >= Math.max(20, f.minutes.before * 0.2)) {
    const more = f.minutes.now > f.minutes.before, tired = f.sleepUsual != null && slept.length >= 3 && mean(slept) < f.sleepUsual - 0.4;
    add("load", "train", more ? "More training than last week" : "A lighter week so far", cap(hoursText(f.minutes.now / 60)) + " so far, and " + hoursText(f.minutes.before / 60) + " by this point last week." + (more ? (tired ? " You've slept a bit less than usual too, so ease off if you feel run down." : " Building up bit by bit is how you get fitter.") : f.week && f.week.done < f.week.target ? " There's still time, and a short session counts." : ""), "#/progress/training");
  }
  if (f.steps && f.steps.train - f.steps.rest >= 2000) add("steps_rest", "train", "You walk less on rest days", "About " + n0(near(f.steps.train, 100)) + " steps on days you train and " + n0(near(f.steps.rest, 100)) + " on days you don't. A walk on a rest day loosens you up.", "#/progress/training");
  if (f.kcal && f.kcal.days >= 4) {
    const by = f.kcal.mean - f.kcal.target, last = "Over your last " + f.kcal.days + " full days you averaged ";
    if (Math.abs(by) <= f.kcal.target * 0.05) add("kcal_on", "food", "Your week averages out", "Some days are higher and some lower, and over your last " + f.kcal.days + " full days it comes to within " + n0(Math.max(10, near(Math.abs(by), 10))) + " kcal a day of your target. The average is what counts.", "#/eating");
    else add("kcal_off", "food", by > 0 ? "A little over, on average" : "Eating less than planned", last + n0(near(Math.abs(by), 10)) + " kcal a day " + (by > 0 ? "more than your target. Oils, sauces and drinks are the usual places to find it." : "less than your target. Eating enough is what keeps your training strong."), "#/eating");
  }
  if (!out.length && p && p.aim) add("aim", "train", "What " + p.name + " is for", p.aim.replace(/\.?$/, ".") + (p.weeksLeft > 1 ? " You have " + p.weeksLeft + " weeks of it." : ""), "#/plan");
  if (!out.length && slept.length >= 4) add("sleep_week", "rest", "Your sleep this week", "You've averaged " + hoursText(mean(slept)) + " a night" + (f.sleepUsual != null ? ", and your usual is " + hoursText(f.sleepUsual) : "") + ".", "#/progress/recovery", nightBars(f));
  return out;
}

/** One about today and one about the week, about different things if they can be. Today's is
    whatever matters most right now. The week's take turns by day, so you aren't told the same
    thing every morning. */
export function pickInsights(f: InsightFacts, turn: number): { day: Insight | null; week: Insight | null } {
  const day = dayInsights(f)[0] || null, all = weekInsights(f), fresh = all.filter((w) => w.area !== day?.area || (w.href !== day.href && w.id.endsWith("_phase"))), from = fresh.length ? fresh : all.filter((w) => w.href !== day?.href);
  return { day, week: from.length ? from[((turn % from.length) + from.length) % from.length] : null };
}
