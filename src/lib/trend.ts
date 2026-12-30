/* trend.ts — where a figure started and where it is now: your first week against your last one.
   Pure functions. */
import type { Point } from "./charts";
import { addDays, daysBetween } from "./dates";

export interface Trend {
  /** The average of the last 7 days that have one, or the latest, for something measured now and then. */
  now: number;
  /** The day of the latest one, and of the first. */
  on: string; from: string;
  /** Where it started, worked out the same way, and how far it's moved. Null until there's enough
      time between the two to say: two weeks, or one for something measured now and then. */
  was: number | null; by: number | null;
  points: Point[];
}
const WEEK = 7, ENOUGH = 3;
const mean = (ps: Point[]) => ps.reduce((n, p) => n + p.value, 0) / ps.length;

/** `points` oldest first. `rare` = body scans and VO2 max, where each one is a measurement of its own. */
export function trendOf(points: Point[], rare = false): Trend | null {
  if (!points.length) return null;
  const first = points[0], last = points[points.length - 1], apart = daysBetween(first.date, last.date), made = (now: number, was: number | null): Trend => ({ now, on: last.date, from: first.date, was, by: was == null ? null : now - was, points });
  if (rare) return made(last.value, apart >= WEEK ? first.value : null);
  const end = points.filter((p) => p.date > addDays(last.date, -WEEK)), start = points.filter((p) => p.date < addDays(first.date, WEEK));
  return made(mean(end), apart >= WEEK * 2 - 1 && start.length >= ENOUGH && end.length >= ENOUGH ? mean(start) : null);
}
/** Which way it's gone: 0 when that's only wobble. */
export const way = (by: number | null, small: number): 1 | -1 | 0 => (by == null || Math.abs(by) < small ? 0 : by > 0 ? 1 : -1);
/** "Down 3", "Up 25 min", "Steady" */
export const movedText = (by: number, small: number, words: (v: number) => string) => { const w = way(by, small); return w ? (w > 0 ? "Up " : "Down ") + words(Math.abs(by)) : "Steady"; };
