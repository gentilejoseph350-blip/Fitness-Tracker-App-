/* watch.ts — what the watch recorded: the figures Garmin sends, what each kind of activity is
   called, and which of your sessions it belongs to. Pure functions. */
import type { SessionType } from "./plan";

/** One day. Anything Garmin didn't have is left out, never filled in. */
export interface DayFigures {
  hours?: number;   // how much of the day the watch has figures for: under 20 means it isn't the whole day
  steps?: number; step_goal?: number; kcal_total?: number; kcal_active?: number; kcal_resting?: number; hr_rest?: number; stress?: number; battery_high?: number; battery_low?: number;
  minutes_moderate?: number; minutes_vigorous?: number; sleep_s?: number; deep_s?: number; light_s?: number; rem_s?: number; awake_s?: number; nap_s?: number; sleep_score?: number; bed?: string; up?: string;
  hrv?: number; hrv_week?: number; hrv_status?: "poor" | "low" | "unbalanced" | "balanced"; hrv_from?: number; hrv_to?: number;
  vo2?: number;   // only on days the watch worked one out
}
export interface ActivityFigures {
  /** Garmin's own name for it, which can include the town. Never put it on a picture to share. */
  name?: string; type: string; start?: string; seconds?: number; moving_s?: number; metres?: number; kcal?: number; hr_avg?: number; hr_max?: number; load?: number; aerobic?: number; anaerobic?: number; vo2max?: number;
  steps?: number; sets?: number; reps?: number; lifts?: { name: string; sets?: number; reps?: number; kg?: number }[]; zones?: number[]; pool_m?: number; lengths?: number; elevation_m?: number; battery_change?: number;
}
/** A day counts as whole once the watch has at least this many hours of it. */
export const WHOLE_DAY = 20;

type Group = "weights" | "swim" | "walk" | "run" | "ride" | "row" | "class" | "sport" | "other";
const GROUPS: [Group, RegExp][] = [
  ["weights", /strength|weight|lifting|crossfit/], ["swim", /swim/], ["walk", /walk|hik|ruck/], ["run", /\brun|running|jog|treadmill|parkrun|\b(5|10)k\b/], ["ride", /cycl|\bbik|\bspin|\bride\b/], ["row", /\brow(ing|er)?\b|\berg\b/],
  ["class", /martial|box|muay|judo|jiu|bjj|\bmma\b|karate|taekwondo|wrestl|yoga|pilates|hiit|danc|circuit|\bclass\b/],
  ["sport", /soccer|football|a-side|basketball|tennis|squash|badminton|padel|golf|rugby|hockey|volley|cricket|climb|boulder|\bski|skat|surf/],
];
/** What sort of thing a Garmin type, or a session's name, is about. */
export function groupOf(text: string): Group { const t = text.toLowerCase().replace(/_/g, " "); return GROUPS.find(([, re]) => re.test(t))?.[0] || "other"; }

const NAMES: Record<string, string> = {
  strength_training: "Weights", lap_swimming: "Pool swim", open_water_swimming: "Open water swim", soccer: "Football", american_football: "American football", indoor_cardio: "Cardio", fitness_equipment: "Gym equipment", hiit: "HIIT",
  mixed_martial_arts: "Martial arts", treadmill_running: "Treadmill run", trail_running: "Trail run", street_running: "Run", track_running: "Track run", running: "Run", walking: "Walk", hiking: "Hike", cycling: "Bike ride", road_biking: "Bike ride",
  indoor_cycling: "Indoor cycling", virtual_ride: "Indoor cycling", indoor_rowing: "Row", rowing: "Row", stair_climbing: "Stairs", multi_sport: "Multisport", other: "Activity", uncategorized: "Activity",
};
export function typeName(type: string): string { return NAMES[type] || type.replace(/_v\d+$/, "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()); }
/** The kind of session to log it as. */
export function sessionType(type: string): SessionType { const g = groupOf(type); return g === "weights" || g === "swim" ? g : g === "class" || g === "sport" ? "class" : "cardio"; }

/** How well an activity suits a session: 3 = clearly, 0 = not at all. The session's own name
    counts most, so a run never ends up on "Row intervals". */
export function fit(type: string, session: { type: SessionType; name: string }): number {
  const g = groupOf(type), said = groupOf(session.name);
  if (g !== "other" && g === said) return 3;
  if (g === "other") return 1;   // "Cardio" or "Other" on the watch could be anything
  if (said !== "other" && said !== session.type && !(said === "sport" && g === "class") && !(said === "class" && g === "sport")) return 0;
  if (session.type === "weights" || session.type === "swim") return g === session.type ? 3 : 0;
  if (session.type === "class") return g === "class" || g === "sport" ? 2 : 0;
  return g === "run" || g === "ride" || g === "row" ? 2 : g === "walk" ? 1 : 0;
}

export interface Recorded { id: string; type: string; start?: string; seconds?: number; /** The session you chose, null for none. Leave out to have it worked out. */ hand?: string | null }
export interface Trained { id: string; type: SessionType; name: string; /** "18:40" if you finished it that day. */ end: string | null }
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** One day's activities and the session each belongs to. What you chose by hand stands. After
    that the best fits go first, one each, and the nearest in time wins a tie. */
export function pair(activities: Recorded[], sessions: Trained[]): Map<string, string> {
  const out = new Map<string, string>(), taken = new Set<string>();
  for (const a of activities) if (a.hand && sessions.some((s) => s.id === a.hand)) { out.set(a.id, a.hand); taken.add(a.hand); }
  const all = activities.filter((a) => a.hand === undefined).flatMap((a) => sessions.map((s) => ({
    a, s, fit: fit(a.type, s), apart: a.start && s.end ? Math.abs(minutes(a.start) + (a.seconds || 0) / 60 - minutes(s.end)) : 1e6,
  }))).filter((x) => x.fit > 0).sort((x, y) => y.fit - x.fit || x.apart - y.apart || (y.a.seconds || 0) - (x.a.seconds || 0));
  for (const x of all) if (!out.has(x.a.id) && !taken.has(x.s.id)) { out.set(x.a.id, x.s.id); taken.add(x.s.id); }
  return out;
}

export const minutesOf = (a: ActivityFigures) => Math.round((a.seconds || 0) / 60);
/** 5023 → "5.02 km", 1200 → "1,200 m" for a swim. */
export function distanceText(m: number, type = ""): string { return m >= 1000 && groupOf(type) !== "swim" ? (Math.round(m / 10) / 100).toLocaleString("en-GB") + " km" : Math.round(m).toLocaleString("en-GB") + " m"; }
/** "62 min, 5.02 km, 540 kcal, heart rate 131" */
export function activityText(a: ActivityFigures, short = false): string {
  return [a.seconds && minutesOf(a) + " min", a.metres && a.metres >= 100 && groupOf(a.type) !== "weights" && distanceText(a.metres, a.type), a.kcal && a.kcal.toLocaleString("en-GB") + " kcal", !short && a.hr_avg && "heart rate " + a.hr_avg].filter(Boolean).join(", ");
}
