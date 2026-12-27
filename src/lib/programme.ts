/* The OLD 40-week programme, read-only: just enough to name the sessions you logged
   against it. Its data (data/programme.json) is unchanged. Nothing new is built on it. */
import raw from "../../data/programme.json";

type Slot = "A" | "B" | "C" | "D" | "E";
interface Raw {
  weeks: { week: number; phase: number }[];
  templates: Record<string, Record<Slot, { name: string; conditioning?: { formats: string[] } }>>;
}
const P = raw as unknown as Raw;

/** Tag stored on every workout logged against the old plan. */
export const LEGACY_VERSION = "legacy-40wk";

export function legacyName(sessionKey: string | null): string {
  const m = /^w(\d+)-([A-E])$/.exec(sessionKey || "");
  const wk = m && P.weeks[+m[1] - 1];
  if (!m || !wk) return "Session " + (sessionKey || "");
  return P.templates[String(wk.phase)][m[2] as Slot].name + " (week " + m[1] + ")";
}
