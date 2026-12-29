/* share.ts — what goes on a picture you share.
   Your weight, health figures and photos are never on one unless you add them, every time: they
   come back as "extras", all off to begin with. Notes, places and the name Garmin gave an
   activity (which often has your town in it) are never offered at all. */
import * as Garmin from "./garmin";
import * as Store from "./store";
import { averageOf, bestsIn, daysIn, hoursAndMinutes, liftedIn, metric, minutesIn, musclesOf, periodOf, personalBests, sessionsIn, weightIn, type Best, type Period } from "./figures";
import type { Figure, Line, Poster, Worked } from "../lib/poster";
import { addDays, dayDate, daysBetween, mondayOf, relativeDate, shortDate, todayDate, weekday, yearDate } from "../lib/dates";
import { levelOf, mostWorked, MUSCLE_IDS, MUSCLES } from "../lib/exercises";
import { schemeText, type Load, type Unit } from "../lib/plan";
import { bestBy, num, weekAverage, type LoggedSet } from "../lib/training";
import { groupOf } from "../lib/watch";

export type ShareKind = "session" | "best" | "week" | "month";
export const KINDS: { v: ShareKind; text: string }[] = [{ v: "session", text: "Session" }, { v: "best", text: "Best" }, { v: "week", text: "Week" }, { v: "month", text: "Month" }];
export interface Option { id: string; name: string }
/** Something private you can add to this one picture. */
export interface Extra extends Figure { id: string; name: string }
export interface Made { poster: Poster; extras: Extra[]; file: string }

/** `photo` = ask for a photo to put it on straight away. */
export const shareHref = (kind: ShareKind, id = "", photo = false) => "#/share/" + encodeURIComponent(kind + (photo ? "+photo" : "") + (id ? "@" + id : ""));
/** The other way round: what a link asks for. */
export function readShare(arg: string): { kind: ShareKind; id: string; photo: boolean } {
  const cut = arg.indexOf("@"), [asked, more] = (cut < 0 ? arg : arg.slice(0, cut)).split("+"), kind = KINDS.find((k) => k.v === asked)?.v;
  return { kind: kind || "session", id: kind && cut >= 0 ? arg.slice(cut + 1) : "", photo: more === "photo" };
}
const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
const upper = (t: string) => t.replace(/^./, (c) => c.toUpperCase());
export const setWords = (s: LoggedSet, load: Load, unit: Unit = "reps") => {
  const kg = s.weight == null || (load === "added" && !s.weight) ? "" : (load === "added" ? "+" : "") + num(s.weight) + " kg";
  const n = s.amount == null ? "" : unit === "reps" ? s.amount + (kg ? "" : s.amount === 1 ? " rep" : " reps") : s.amount + (unit === "seconds" ? " secs" : " m");
  return [kg, n].filter(Boolean).join(" × ");
};
const tonnes = (kg: number): Figure[] => (kg >= 1000 ? [{ value: (kg / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1, minimumFractionDigits: 1 }), label: "tonnes lifted" }] : kg > 0 ? [{ value: n0(kg), label: "kg lifted" }] : []);

// ---------------- which ones there are ----------------
const finished = () => Store.workoutsNewestFirst().filter((w) => w.completed && !w.legacy);
const bestId = (b: Best) => b.name + "@" + b.date + (b.tested ? "@tested" : "");
export const bestHref = (b: Best) => shareHref("best", bestId(b));
/** A lift's newest personal best in those days. */
export const bestOf = (name: string, from = "", to = "9999") => personalBests().find((b) => b.name.toLowerCase() === name.toLowerCase() && b.date >= from && b.date <= to);
/** What you can make a picture of, newest first. */
export function optionsFor(kind: ShareKind, chosen = ""): Option[] {
  const today = todayDate();
  if (kind === "session") return finished().filter((w, i) => i < 60 || w.key === chosen).map((w) => ({ id: w.key, name: w.title + ", " + relativeDate(w.date, today) }));
  if (kind === "best") return personalBests().filter((b, i) => i < 60 || bestId(b) === chosen).map((b) => ({ id: bestId(b), name: b.name + " " + setWords(b.set, b.load) + ", " + relativeDate(b.date, today) }));
  const starts = Array.from(new Set(finished().filter((w) => w.date <= today && w.date >= Store.dayOne()).map((w) => (kind === "week" ? mondayOf(w.date) : w.date.slice(0, 8) + "01"))));
  return starts.filter((d, i) => i < 26 || d === chosen).map((d) => ({ id: d, name: periodOf(kind, d).name }));
}

// ---------------- the pictures ----------------
export function posterFor(kind: ShareKind, id: string): Made | null {
  if (kind === "session") { const w = Store.workout(id); return w && w.completed && !w.legacy ? sessionPoster(w) : null; }
  if (kind === "best") { const b = personalBests().find((x) => bestId(x) === id); return b ? bestPoster(b) : null; }
  const p = periodOf(kind, id), mine = sessionsIn(p.from, p.upTo);
  return mine.length ? spanPoster(p, mine) : null;
}
const fileName = (...t: string[]) => ["fat2fit", ...t].join(" ").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const blank = { figures: [], lines: [], big: [] };

/** The muscles those sessions worked. A week or a month uses the app's own scale of sets a week.
    One session is shaded against its own most worked muscle. */
function worked(ws: Store.Workout[], weeks = 0): { map?: Worked } {
  const { sets } = musclesOf(ws), most = mostWorked(sets).map((m) => MUSCLES[m].name.toLowerCase()), top = Math.max(...Object.values(sets));
  if (!most.length) return {};
  return { map: { shade: Object.fromEntries(MUSCLE_IDS.map((m) => [m, weeks ? levelOf(sets[m] / weeks) : Math.ceil(sets[m] / top * 4)])), most: "Mostly " + (most.length > 1 ? most.slice(0, -1).join(", ") + " and " + most[most.length - 1] : most[0]) } };
}

/** The set worth showing: the strongest, or one with as much weight and more reps (sets of
    over 12 don't have an estimated max, so they need their own look). */
function topSet(sets: LoggedSet[], load: Load, unit: Unit, own: number): LoggedSet | undefined {
  const best = ((unit === "reps" && bestBy("e1rm", load === "added" ? sets.map((s) => ({ ...s, weight: s.weight ?? 0 })) : sets, load === "added" ? own : 0)) || bestBy("weight", sets) || bestBy("amount", sets))?.set;
  return best && sets.reduce((a, b) => ((b.weight || 0) >= (a.weight || 0) && (b.amount || 0) > (a.amount || 0) ? b : a), best);
}
function sessionPoster(w: Store.Workout): Made {
  const acts = Garmin.activitiesFor(w).map(Garmin.figures), minutes = Garmin.minutesFor(w)?.n || 0, weights = w.type === "weights", own = Store.bodyweightOn(w.date) || 0;
  const bests = new Set(personalBests().filter((b) => b.date === w.date && !b.tested).map((b) => b.name.toLowerCase()));
  const lines = Store.exercisesIn(w).map((name): Line => {
    const sets = Store.loggedSets(w, name), load = Store.loadOf(w, name), unit = Store.setsOf(w.key, name)[0].unit, planned = w.snapshot?.items.find((i) => i.name === name);
    const best = topSet(sets, load, unit, own);
    return { name, value: best ? setWords(best, load, unit) : planned ? schemeText(planned) : "", best: bests.has(name.toLowerCase()) };
  });
  const metres = weights ? 0 : acts.reduce((n, a) => n + (groupOf(a.type) === "weights" ? 0 : a.metres || 0), 0), swim = w.type === "swim" || acts.some((a) => groupOf(a.type) === "swim");
  const far: Figure[] = metres >= 100 ? [metres >= 1000 && !swim ? { value: (metres / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1 }), label: "km" } : { value: n0(metres), label: "metres" }] : [];
  const sets = weights ? Store.workoutSets(w.key).filter((e) => e.done).length : 0, time: Figure[] = minutes ? [{ value: String(minutes), label: "minutes" }] : [];
  const hr = acts.filter((a) => a.hr_avg && a.seconds), secs = hr.reduce((n, a) => n + a.seconds!, 0), kcal = acts.reduce((n, a) => n + (a.kcal || 0), 0);
  return {
    file: fileName(w.title, w.date),
    // With no exercises to list, the time and distance are the big words.
    poster: { ...blank, ...worked([w]), when: dayDate(w.date), name: w.title, lines, ...(lines.length ? { figures: [...time, ...(sets ? [{ value: String(sets), label: sets === 1 ? "set" : "sets" }] : []), ...(weights ? tonnes(liftedIn([w])) : far)] }
      : { big: [...time.map((f) => f.value + " min"), ...far.map((f) => f.value + (f.label === "km" ? " km" : " m"))] }) },
    extras: [...(secs ? [{ id: "hr", name: "Heart rate", value: String(Math.round(hr.reduce((n, a) => n + a.hr_avg! * a.seconds!, 0) / secs)), label: "average heart rate" }] : []), ...(kcal ? [{ id: "kcal", name: "Calories", value: n0(kcal), label: "kcal burned" }] : [])],
  };
}

function bestPoster(b: Best): Made {
  const { weight, amount } = b.set, reps = amount === 1 ? (b.tested ? "One-rep max" : "For one") : "For " + amount + " reps", kg = weight ? (b.load === "added" ? "+" : "") + num(weight) + " kg" : "";
  const near = weekAverage(Store.weighIns(), b.date), was = (b.before.set.weight || 0) <= (weight || 0) ? "Before: " + setWords(b.before.set, b.load) + ", " + yearDate(b.before.date, b.date) : "";
  return {
    file: fileName(b.name, "best", b.date),
    poster: { ...blank, when: dayDate(b.date), banner: "Personal best", name: b.name, big: kg ? [kg, reps] : [amount + (amount === 1 ? " rep" : " reps")], note: [b.load === "per_hand" && "In each hand.", b.load === "added" && kg && "On top of my own weight.", was && was + "."].filter(Boolean).join(" ") },
    extras: near ? [{ id: "weight", name: "My weight", value: near.avg.toFixed(1) + " kg", label: "my weight" }] : [],
  };
}

const TYPES = [["weights", "weights session", "weights sessions"], ["class", "class", "classes"], ["swim", "swim", "swims"], ["cardio", "cardio session", "cardio sessions"]];
function spanPoster(p: Period, mine: Store.Workout[]): Made {
  const today = todayDate(), minutes = minutesIn(mine), on = (d: string) => mine.filter((w) => w.date === d), week = p.kind === "week", bests = bestsIn(p.from, p.upTo);
  const kinds = TYPES.flatMap(([t, one, many]) => { const n = mine.filter((w) => w.type === t).length; return n ? [n + " " + (n === 1 ? one : many)] : []; }).join(", ");
  const w = weightIn(p.from, p.upTo, week ? addDays(p.upTo, -7) : undefined), weighed = Store.weighIns().some((x) => x.date >= p.from && x.date <= p.upTo), usual = (id: string) => { const a = averageOf(metric(id), p.from, p.upTo); return a && a.n >= 3 ? a.value : null; };
  const sleep = usual("sleep"), hr = usual("hr"), steps = usual("steps"), moved = w?.change != null && Math.abs(w.change) >= 0.05 ? ", " + (w.change < 0 ? "down " : "up ") + Math.abs(w.change).toFixed(1) : "";
  return {
    file: fileName(p.kind, p.from),
    poster: {
      ...blank, ...worked(mine, week ? 1 : Math.max(1, (daysBetween(p.from, p.upTo) + 1) / 7)), when: week ? (p.from.slice(0, 7) === p.to.slice(0, 7) ? String(Number(p.from.slice(8))) : shortDate(p.from)) + " to " + shortDate(p.to) : p.name, name: mine.length + (mine.length === 1 ? " session" : " sessions"),
      figures: [...(minutes ? [{ value: hoursAndMinutes(minutes).replace(/ min$/, minutes < 60 ? " min" : ""), label: "trained" }] : []), ...tonnes(liftedIn(mine)), ...(bests.length ? [{ value: String(bests.length), label: bests.length === 1 ? "personal best" : "personal bests" }] : [])],
      lines: bests.map((b) => ({ name: b.name, value: setWords(b.set, b.load), best: true })),
      note: week ? "" : upper(kinds) + ".",
      ...(week ? { week: daysIn(p.from, p.to).map((d) => ({ letter: dayDate(d)[0], sessions: on(d).map((x) => ({ name: x.title, minutes: Garmin.minutesFor(x)?.n || 0 })) })) }
        : { month: { gap: weekday(p.from) - 1, days: daysIn(p.from, p.to).map((d) => ({ n: Number(d.slice(8)), count: on(d).length, later: d > today })) } }),
    },
    extras: [
      ...(w && weighed ? [{ id: "weight", name: "My weight", value: w.kg.toFixed(1) + " kg", label: "my weight" + moved }] : []),
      ...(sleep != null ? [{ id: "sleep", name: "Sleep", value: hoursAndMinutes(Math.round(sleep * 60)).replace(/ min$/, ""), label: "sleep a night" }] : []),
      ...(hr != null ? [{ id: "hr", name: "Resting heart rate", value: n0(hr), label: "resting heart rate" }] : []),
      ...(steps != null ? [{ id: "steps", name: "Steps", value: n0(steps), label: "steps a day" }] : []),
    ],
  };
}
