/* week.ts — one week, Monday to Sunday, a day at a time: what you did, or what's planned. Insights
   and Plan both draw this, so they can't disagree. */
import * as Store from "./store";
import { sessionsIn } from "./figures";
import { weekLine } from "../lib/call";
import { addDays, dayDate, daysBetween, mondayOf, todayDate } from "../lib/dates";
import { programme, weekOf, type Plan, type SessionType } from "../lib/plan";

/** done = finished, open = started today, planned = still to come, rest = nothing due, before and
    after = outside the plan, free = no plan to say. */
export type DayState = "done" | "open" | "planned" | "rest" | "before" | "after" | "free";
export interface DaySession { key: string; title: string; type: SessionType; href: string }
export interface PlanDay { date: string; state: DayState; now: boolean; past: boolean; sessions: DaySession[]; planned: { key: string; name: string; type: SessionType; minutes: number; moved: boolean } | null }
export interface PlanWeek { from: string; to: string; title: string; days: PlanDay[]; done: number; target: number | null; line: string }

/** `plan` as it stands, and the day to show the week of (see Store.currentPlan). */
export function weekFor(plan: Plan | null, when: string): PlanWeek {
  const today = todayDate(), from = mondayOf(when), to = addDays(from, 6), w = plan && weekOf(plan, when), mine = sessionsIn(from, to), counted = w ? mine.filter((x) => x.date >= w.first) : mine;
  const ahead = new Map(plan ? Store.daysAhead(when).map((d) => [d.date, d]) : []), started = Store.workoutsNewestFirst().find((x) => x.date === today && !x.completed && !x.legacy && x.snapshot && x.sessionKey && Store.hasContent(x));
  const link = (x: Store.Workout): DaySession => ({ key: x.key, title: x.title, type: x.type, href: "#/session/" + encodeURIComponent(x.sessionKey!) });
  const days = Array.from({ length: 7 }, (_, i): PlanDay => {
    const date = addDays(from, i), did = mine.filter((x) => x.date === date).reverse(), next = ahead.get(date), s = next?.key ? plan!.sessions.find((x) => x.key === next.key) : undefined, open = date === today ? started : undefined;
    const state: DayState = open ? "open" : did.length ? "done" : !plan ? "free" : date < plan.startsOn ? "before" : date > plan.endsOn ? "after" : s ? "planned" : "rest";
    return { date, state, now: date === today, past: date < today, sessions: [...(open ? [link(open)] : []), ...did.map(link)], planned: !did.length && !open && s ? { key: s.key, name: s.name, type: s.type, minutes: s.minutes, moved: !!next!.moved } : null };
  });
  const left = daysBetween(today, to) + (mine.some((x) => x.date === today) ? 0 : 1), here = today >= from && today <= to && !!plan && programme(plan, today).state === "on";
  return { from, to, title: here || !plan ? "This week" : today < plan.startsOn ? (mondayOf(today) === from ? "This week" : "Your first week") : "This week", days, done: counted.length, target: w ? w.target : null, line: w && here ? weekLine(counted.length, w, left) : plan && today < plan.startsOn ? "Your programme starts " + dayDate(plan.startsOn) + "." : "" };
}
