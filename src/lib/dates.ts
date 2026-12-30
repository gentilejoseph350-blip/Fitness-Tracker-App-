/* Dates as plain "YYYY-MM-DD" text, in the phone's own time zone. All arithmetic goes
   through UTC so the clocks changing can never shift a day. */
export function todayDate(): string {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function utc(d: string): number { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)); }
export function isDate(d: unknown): d is string {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(utc(d)).toISOString().slice(0, 10) === d;
}
export function addDays(d: string, n: number): string { return new Date(utc(d) + n * 86400000).toISOString().slice(0, 10); }
/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: string, b: string): number { return Math.round((utc(b) - utc(a)) / 86400000); }
/** 1 = Monday … 7 = Sunday */
export function weekday(d: string): number { return new Date(utc(d)).getUTCDay() || 7; }
export function mondayOf(d: string): string { return addDays(d, 1 - weekday(d)); }

function fmt(d: string, o: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "UTC" }).format(new Date(utc(d)));
}
export function longDate(d: string): string { return fmt(d, { weekday: "long", day: "numeric", month: "long" }); }
export function shortDate(d: string): string { return fmt(d, { day: "numeric", month: "short" }); }
export function dayDate(d: string): string { return fmt(d, { weekday: "short", day: "numeric", month: "short" }); }
/** "4 Jan", with the year once it's nearly a year ago. */
export function yearDate(d: string, today: string): string { return shortDate(d) + (daysBetween(d, today) > 330 ? " " + d.slice(0, 4) : ""); }
/** Which day a moment was, on this phone's clock. */
export function localDay(iso: string): string {
  const d = new Date(iso);
  return isNaN(+d) ? iso.slice(0, 10) : d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
/** How far off a day ahead is: "today", "tomorrow", "in 5 days", "in 3 weeks". */
export function inDays(d: string, today: string): string {
  const n = daysBetween(today, d);
  return n <= 0 ? "today" : n === 1 ? "tomorrow" : n < 14 ? "in " + n + " days" : "in " + Math.round(n / 7) + " weeks";
}
/** "today", "yesterday", "Mon 4 Jan" */
export function relativeDate(d: string, today: string): string {
  const n = daysBetween(d, today);
  return n === 0 ? "today" : n === 1 ? "yesterday" : n === -1 ? "tomorrow" : dayDate(d);
}
