/* charts.ts — the sums behind the charts: round numbers up the side, dates along the bottom.
   What gets drawn is in components/Chart.tsx. */
import { addDays, dayDate, daysBetween, shortDate } from "./dates";

export interface Point { date: string; value: number }

/** Round numbers that take in everything from lo to hi, about `about` steps of them.
    `whole` = things you can't have half of, like sessions. */
export function ticks(lo: number, hi: number, whole = false, about = 4): number[] {
  const raw = Math.max(hi - lo, 1e-6) / about, pow = 10 ** Math.floor(Math.log10(raw)), n = raw / pow;
  let step = (n <= 1.01 ? 1 : n <= 2.01 ? 2 : n <= 5.01 ? 5 : 10) * pow;
  if (whole) step = Math.max(1, Math.round(step));
  const from = Math.floor(lo / step + 1e-9), to = Math.max(from + 1, Math.ceil(hi / step - 1e-9));
  return Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toPrecision(12)));
}

/** A few dates to print along the bottom, as many as fit. */
export function dateTicks(from: string, to: string, width: number): { date: string; text: string }[] {
  const days = daysBetween(from, to);
  if (days < 1) return [{ date: from, text: shortDate(from) }];
  if (days < 7) return Array.from({ length: days + 1 }, (_, i) => addDays(from, i)).map((date) => ({ date, text: dayDate(date).slice(0, 3) }));
  const n = Math.max(2, Math.min(4, Math.floor(width / 84), days + 1));
  return Array.from({ length: n }, (_, i) => addDays(from, Math.round(days * i / (n - 1)))).map((date) => ({ date, text: days > 330 ? shortDate(date).replace(/^\d+ /, "") + " " + date.slice(2, 4) : shortDate(date) }));
}

/** 1234.5 → "1,234.5", with no more decimals than it needs. */
export const plain = (v: number) => (Math.round(v * 100) / 100).toLocaleString("en-GB");
/** The one of `dates` (sorted) closest to `day`. */
export function nearest(dates: string[], day: string): string {
  return dates.reduce((a, b) => (Math.abs(daysBetween(b, day)) <= Math.abs(daysBetween(a, day)) ? b : a));
}
/** One figure a day: the average when there are several. In date order. */
export function daily(points: Point[]): Point[] {
  const by = new Map<string, number[]>();
  for (const p of points) by.set(p.date, (by.get(p.date) || []).concat(p.value));
  return Array.from(by, ([date, v]) => ({ date, value: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => (a.date < b.date ? -1 : 1));
}
