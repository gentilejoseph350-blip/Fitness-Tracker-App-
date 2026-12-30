/* training.ts — "what should I do today?" and "what weight should I use?".
   Plain rules taken from the plan, no AI. Pure functions. */
import { addDays, daysBetween, weekday } from "./dates";
import { quota, weekOf, type Exercise, type Plan, type PlanItem, type PlanSession } from "./plan";

export type Effort = "easy" | "solid" | "grind";
export interface Done { key: string; date: string; effort: Effort | null }
/** One session you've put on a particular day. It stops counting once it's done or the day has gone. */
export interface Move { id: string; key: string; day: string }

export interface Suggestion {
  key: string | null;                     // null = nothing left that has to be done
  reason: string;
  bonus: boolean;                         // it would be on top of what the week asks for
  options: { session: PlanSession; done: number; quota: number; available: boolean }[];
}

/** Pick today's session from what's left of the week, Monday to Sunday. `done` = finished
    sessions of this plan (any date); `plan` = the plan as it stands today. A session you
    moved to today comes first; one you moved to a later day is left out until then. */
export function suggest(plan: Plan, done: Done[], today: string, moves: Move[] = []): Suggestion | null {
  const week = weekOf(plan, today);
  if (!week) return null;
  const inWeek = done.filter((d) => d.date >= week.first && d.date <= week.to);   // anything from before the plan started doesn't count
  const count = (key: string, from = week.from) => done.filter((d) => d.key === key && d.date >= from && d.date < addDays(from, 7)).length;
  const typeOf = new Map(plan.sessions.map((s) => [s.key, s.type]));
  const doneToday = done.filter((d) => d.date === today);
  const yesterday = addDays(today, -1);
  const classYesterday = done.find((d) => d.date === yesterday && typeOf.get(d.key) === "class");
  const hardYesterday = !!classYesterday && classYesterday.effort !== "easy";
  const hit = inWeek.length >= week.target;

  const options = plan.sessions.map((s) => ({
    session: s, done: count(s.key), quota: quota(s, week, count(s.key, addDays(week.from, -7))),
    available: !s.days || s.days.includes(weekday(today)),
  }));
  type Option = (typeof options)[number];
  const pick = (o: Option, reason: string, bonus = hit): Suggestion => ({ key: o.session.key, reason, bonus, options }), rest = (reason: string): Suggestion => ({ key: null, reason, bonus: false, options });
  const later = (key: string) => moves.filter((m) => m.key === key && m.day > today).length;
  const open = options.filter((o) => o.available && o.done + later(o.session.key) < o.quota && !doneToday.some((d) => d.key === o.session.key));
  const text = (o: Option) => (o.done || o.quota > 1 ? "You've done " + o.done + " of " + o.quota + " this week." : "You haven't done it yet this week.");

  const due = moves.find((m) => m.day === today && !doneToday.some((d) => d.key === m.key));
  const dueToday = due && options.find((o) => o.session.key === due.key);
  if (dueToday) return pick(dueToday, "You moved this one to today. " + text(dueToday), false);

  const swim = open.find((o) => o.session.type === "swim");
  if (doneToday.length) {
    if (swim && !doneToday.some((d) => typeOf.get(d.key) === "swim") && doneToday.some((d) => typeOf.get(d.key) === "weights")) return pick(swim, "Weights are done, and a short swim can follow. " + text(swim));
    return rest("That's today done. Doubling up counts if you want another.");
  }
  const cls = open.find((o) => o.session.type === "class");
  if (cls && !hit) {
    // Classes only run on some days, so take one unless there's slack left this week.
    const days = (cls.session.days || [1, 2, 3, 4, 5, 6, 7]).filter((d) => d >= weekday(today)).length;
    const runs = cls.session.days ? " Classes run " + dayRange(cls.session.days) + ", so take one while you can." : "";
    if (!classYesterday || cls.quota - cls.done >= days) return pick(cls, text(cls) + runs);
  }

  const lastDone = (key: string) => done.filter((d) => d.key === key && d.date < today).reduce<string | null>((m, d) => (!m || d.date > m ? d.date : m), null);
  const weights = open.filter((o) => o.session.type === "weights").map((o) => {
    const last = lastDone(o.session.key);
    let score = (o.quota - o.done) / o.quota * 10 + Math.min(last ? daysBetween(last, today) : 14, 14) * 0.3;
    if (o.session.legs && hardYesterday) score -= 100;
    if (last === yesterday) score -= 20;
    return { o, score };
  }).sort((a, b) => b.score - a.score);
  const best = weights[0]?.o, fresh = best && !(best.session.legs && hardYesterday);
  if (hit) {
    const line = "You've hit " + week.target + " sessions this week. ";
    return best && fresh ? pick(best, line + "This one's a bonus, and " + best.session.name + " is the one you're short on.") : rest(line + "Anything else is a bonus.");
  }
  if (best && fresh) {
    const legsHeld = hardYesterday && weights.some((w) => w.o.session.legs);
    return pick(best, text(best) + (legsHeld ? " Legs can wait, as you did a class yesterday." : ""));
  }
  if (swim) return pick(swim, text(swim));
  if (cls) return pick(cls, text(cls));
  if (best) return rest("Only legs are left, and you did a class yesterday. Rest today, or go lighter if you feel fresh.");
  return rest("Nothing left that has to be done today. Rest, or pick an extra.");
}
const DAY = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
function dayRange(d: number[]): string {
  const run = d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  return run ? DAY[d[0]] + " to " + DAY[d[d.length - 1]] : d.map((x) => DAY[x]).join(", ");
}

/** One day still to come this week, and the session that would suit it. null = a rest day. */
export interface DayAhead { date: string; key: string | null; /** You moved it to that day yourself. */ moved: boolean }
/** The rest of the week, day by day: what's left of the target spread over the days that are
    left, by the same rules as today's suggestion. It's a guide, so nothing is saved. `resting` =
    you've chosen to rest today. */
export function weekAhead(plan: Plan, done: Done[], today: string, moves: Move[] = [], resting = false): DayAhead[] {
  const week = weekOf(plan, today);
  if (!week) return [];
  const all = [...done], first = done.some((d) => d.date === today) ? addDays(today, 1) : today, days: string[] = [];
  for (let d = first; d <= week.to && d <= plan.endsOn; d = addDays(d, 1)) days.push(d);
  const put = new Set(moves.map((m) => m.day).filter((d) => days.includes(d))), free = days.filter((d) => !put.has(d) && !(resting && d === today));
  const left = Math.min(free.length, Math.max(0, week.target - done.filter((d) => d.date >= week.first && d.date <= week.to).length - put.size));
  const train = new Set(free.filter((_, i) => Math.ceil((i + 1) * left / free.length) > Math.ceil(i * left / free.length)));
  return days.map((date) => {
    const s = put.has(date) || train.has(date) ? suggest(plan, all, date, moves) : null, key = s && !s.bonus ? s.key : null;
    if (key) all.push({ key, date, effort: null });
    return { date, key, moved: put.has(date) && !!key };
  });
}

// ---------------- short on time, or not up to much ----------------
/** Roughly how long one set and its rest take, in minutes. */
const setMinutes = (e: Exercise) => (e.unit === "seconds" ? 1.5 : isMainLift(e) ? 3.25 : 2.25);
const WARM_UP = 5;
/** About how long those exercises take with their rests, to the nearest 5 minutes. */
export const minutesFor = (items: Exercise[]) => Math.max(15, Math.round((WARM_UP + items.reduce((n, i) => n + i.sets * setMinutes(i), 0)) / 5) * 5);
export const LIGHTER = 0.9;   // a lighter day: 10% off the weights, and one set fewer
/** What to keep of a session when there's less time. The main lifts come first, and everything
    kept gets two sets before anything gets a third. */
export function shorten(s: Pick<PlanSession, "type" | "minutes">, items: PlanItem[], minutes: number, lighter: boolean): { item: string; sets: number }[] {
  const want = (i: PlanItem) => (lighter && i.sets > 2 ? i.sets - 1 : i.sets);
  if (minutes >= s.minutes) return items.map((i) => ({ item: i.id, sets: want(i) }));
  if (s.type !== "weights") return items.slice(0, Math.max(1, Math.ceil((items.length * minutes) / s.minutes))).map((i) => ({ item: i.id, sets: want(i) }));
  // The plan says how long the whole thing takes, so use that to set the pace.
  const usual = items.reduce((n, i) => n + i.sets * setMinutes(i), 0), pace = usual ? Math.min(1.5, Math.max(0.6, (s.minutes - WARM_UP) / usual)) : 1;
  const order = [...items].sort((a, b) => Number(isMainLift(b)) - Number(isMainLift(a))), kept = new Map<string, number>();
  let left = minutes - WARM_UP;
  const add = (i: PlanItem, sets: number) => {
    const cost = sets * setMinutes(i) * pace;
    if (cost > left && kept.size) return false;
    kept.set(i.id, (kept.get(i.id) || 0) + sets); left -= cost;
    return true;
  };
  for (const i of order) add(i, Math.min(2, want(i)));
  for (let more = true; more;) { more = false; for (const i of order) if (kept.has(i.id) && kept.get(i.id)! < want(i) && add(i, 1)) more = true; }
  return items.flatMap((i) => (kept.has(i.id) ? [{ item: i.id, sets: kept.get(i.id)! }] : []));
}

// ---------------- weights ----------------
export interface LoggedSet { weight: number | null; amount: number | null; effort: Effort | null }
export interface Target { weight: number | null; amount: number | null }
export interface NextTarget { sets: Target[]; message: string; up: boolean }

export function num(n: number | null | undefined): string { return n == null ? "" : String(Math.round(n * 100) / 100); }
/** "up 0.4 kg", "no change" */
export const signed = (n: number, unit = "") => (Math.abs(n) < 0.05 ? "no change" : (n > 0 ? "up " : "down ") + num(Math.round(Math.abs(n) * 10) / 10) + unit);

/** "80 kg × 8, 8, 7" or "80 kg × 8, 85 kg × 6" */
export function setsText(sets: LoggedSet[], load: Exercise["load"]): string {
  const out: { w: number | null; r: string[] }[] = [];
  for (const s of sets) {
    const r = s.amount == null ? "✓" : String(s.amount);
    const g = out[out.length - 1];
    if (g && g.w === s.weight) g.r.push(r); else out.push({ w: s.weight, r: [r] });
  }
  return out.map((g) => (g.w == null || (load === "added" && g.w === 0) ? "" : (load === "added" ? "+" : "") + num(g.w) + " kg × ") + g.r.join(", ")).join(", ");
}

type Range = Pick<Exercise, "min" | "max">;
/** A weight to start a different rep range with: what your best set last time says you could
    do for the most reps in the new one, rounded down. */
function startAt(e: Exercise, last: LoggedSet[], own: number): number | null {
  const best = bestBy("e1rm", e.load === "added" ? last.map((s) => ({ ...s, weight: s.weight ?? 0 })) : last, own);
  if (!best || !e.max || e.max > 15) return null;
  const kg = (best.value + own) / (1 + e.max / 30) - own, step = kg < 15 ? 1 : 2.5;
  return Math.max(0, Math.floor(kg / step + 1e-9) * step);
}

/** What to aim for, from last time. The plan's rule: when every set reaches the top of
    the rep range, add weight. Otherwise keep the weight. On a lighter day (ease under 1),
    take some off instead. `before` is the range the plan had last time: if it's different
    now, last time's weight no longer fits. `own` is your bodyweight, for pull-ups and dips. */
export function nextTarget(e: Exercise, last: LoggedSet[] | null, ease = 1, before: Range | null = null, own: number | null = null): NextTarget {
  const n = e.sets;
  if (ease < 1 && last?.length) {
    const less = (kg: number) => { const step = kg < 15 ? 1 : 2.5; return Math.floor((kg * ease) / step + 1e-9) * step; };
    return { up: false, message: e.load !== "none" && last.some((s) => s.weight) ? "Lighter day: about " + Math.round((1 - ease) * 100) + "% under last time." : "",
      sets: Array.from({ length: n }, (_, i) => { const s = last[Math.min(i, last.length - 1)]; return { weight: s.weight == null ? null : less(s.weight), amount: s.amount ?? e.max }; }) };
  }
  if (!last || !last.length) {
    // Suggest the bottom of the range, so a quick tick never claims more than you did.
    return { sets: Array.from({ length: n }, () => ({ weight: null, amount: e.min ?? e.max })), up: false,
      message: e.load === "none" ? "First time. Aim for " + (schemeText0(e) || "a steady effort") + "." : e.load === "added" ? "First time. Leave the weight blank for bodyweight only." : "First time. Pick a weight you could do a couple more reps with." };
  }
  const hasWeight = last.some((s) => s.weight != null);
  if (before && e.unit === "reps" && (hasWeight || e.load === "added") && (before.min !== e.min || before.max !== e.max) && (e.load !== "added" || own)) {
    const kg = startAt(e, last, e.load === "added" ? own! : 0);
    if (kg != null) return { up: false, message: "New rep range, so " + (kg ? "start at " + (e.load === "added" ? "+" : "") + num(kg) + " kg" : "start with no added weight") + ". Worked out from last time.",
      sets: Array.from({ length: n }, () => ({ weight: kg || null, amount: e.min ?? e.max })) };
  }
  const top = e.max;
  const up = e.load !== "none" && hasWeight && e.inc > 0 && top != null && last.length >= n && last.every((s) => s.amount != null && s.amount >= top);
  const sets = Array.from({ length: n }, (_, i) => {
    const s = last[Math.min(i, last.length - 1)];
    return { weight: s.weight == null ? null : up ? s.weight + e.inc : s.weight, amount: up ? e.min ?? top : s.amount ?? e.max };
  });
  return { sets, up, message: up ? "Every set hit " + top + " last time, so go up " + num(e.inc) + " kg." : "" };
}
function schemeText0(e: Exercise): string { return e.scheme || (e.min != null && e.max != null && e.min !== e.max ? e.min + "–" + e.max : num(e.max ?? e.min)); }

// ---------------- progress ----------------
export type Metric = "weight" | "amount" | "e1rm";
/** Estimated one-rep max (Epley): weight × (1 + reps ÷ 30). Past 12 reps it's too rough to
    be worth showing. For pull-ups and dips your own weight counts, then comes off again. */
export function oneRepMax(s: LoggedSet, bodyweight = 0): number | null {
  if (!s.amount || s.amount > 12 || s.weight == null || s.weight + bodyweight <= 0) return null;
  const all = s.weight + bodyweight;
  return (s.amount === 1 ? all : all * (1 + s.amount / 30)) - bodyweight;
}
/** The best set of a day by that measure, or null if none has one. */
export function bestBy(metric: Metric, sets: LoggedSet[], bodyweight = 0): { value: number; set: LoggedSet } | null {
  let best: { value: number; set: LoggedSet } | null = null;
  for (const set of sets) {
    const value = metric === "weight" ? set.weight : metric === "amount" ? set.amount : oneRepMax(set, bodyweight);
    if (value == null || (metric === "amount" && value === 0)) continue;
    if (!best || value > best.value || (value === best.value && (set.amount || 0) > (best.set.amount || 0))) best = { value, set };
  }
  return best;
}
/** How long a lift has been stuck: the day of your best, and the sessions since then that
    haven't beaten it. Only once that's 3 or more sessions over about 3 weeks, on something you
    still do. Days in date order, lighter days left out. */
export function stalledSince(days: { date: string; value: number }[], today: string): { since: string; sessions: number } | null {
  let best = -Infinity, since = "", sessions = 0;
  for (const d of days) if (d.value > best * (best > 0 ? 1.005 : 1)) { best = d.value; since = d.date; sessions = 0; } else sessions++;
  const last = days[days.length - 1]?.date;
  return last && sessions >= 3 && daysBetween(since, last) >= 18 && daysBetween(last, today) <= 21 ? { since, sessions } : null;
}
/** Rest after a set: longer for heavy, low-rep lifts. */
export function isMainLift(e: Exercise): boolean { return e.load !== "none" && e.unit === "reps" && (e.max ?? 8) <= 10; }

// ---------------- weigh-ins ----------------
export interface WeighIn { date: string; kg: number }
/** Average of the 7 days ending on `end`, or null if there were no weigh-ins. */
export function weekAverage(w: WeighIn[], end: string): { avg: number; n: number } | null {
  const from = addDays(end, -6);
  const xs = w.filter((x) => x.date >= from && x.date <= end);
  return xs.length ? { avg: xs.reduce((s, x) => s + x.kg, 0) / xs.length, n: xs.length } : null;
}
