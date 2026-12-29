/* home.ts — the parts of the Today screen, and which ones you've chosen to see, in what order.
   To add one: a line here in the place it should turn up, what it shows in views/Today.tsx, and
   its name in server/tools.js so the coach can move it too. */
import * as Store from "./store";

/** `off` = hidden until you switch it on, because another part already covers it. */
export const HOME = [
  { id: "call", name: "Coach's call" },
  { id: "session", name: "Today's session" },
  { id: "week", name: "This week" },
  { id: "glance", name: "At a glance" },
  { id: "muscles", name: "Muscle map" },
  { id: "cards", name: "Coach's suggestions" },
  { id: "wins", name: "Weekly wins" },
  { id: "why", name: "Worth knowing" },
  { id: "review", name: "Weekly check-in" },
  { id: "checkin", name: "Check-ins" },
  { id: "targets", name: "Calories, protein and steps", off: true },
  { id: "recovery", name: "Sleep and recovery in full", off: true },
  { id: "weight", name: "Weigh-in box", off: true },
] as const satisfies { id: string; name: string; off?: true }[];
export type HomeId = (typeof HOME)[number]["id"];
export interface HomePart { id: HomeId; name: string; shown: boolean }
const IDS = HOME.map((h) => h.id) as HomeId[], OFF = HOME.filter((h) => "off" in h).map((h) => h.id as string);
/** Names a part used to have, so a card from an old chat still works. */
export const homeId = (id: string): string => (id === "block" ? "week" : id);

/* The layout is saved with the number it was made under. Version 2 is the dashboard: anything
   saved before it starts again from the new order, still leaving out what you'd switched off. */
const VERSION = 2, KEPT_OFF = ["session", "review", "checkin"];
function saved(): { order: string[]; hidden: string[]; tiles: string[] } {
  const h = Store.prefs().home;
  return h.v >= VERSION ? h : { order: [], hidden: [...OFF, ...h.hidden.filter((x) => KEPT_OFF.includes(x))], tiles: [] };
}
/** Every part, in your order. One added in a later version turns up in its usual place, and
    stays off if it comes switched off. */
export function homeParts(): HomePart[] {
  const { order, hidden } = saved(), out = Array.from(new Set(order.map(homeId))).filter((id): id is HomeId => IDS.includes(id as HomeId));
  IDS.forEach((id, i) => {
    if (out.includes(id)) return;
    const before = IDS.slice(0, i).reverse().find((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id);
  });
  return out.map((id) => ({ id, name: HOME.find((h) => h.id === id)!.name, shown: !hidden.includes(id) && (order.map(homeId).includes(id) || !OFF.includes(id)) }));
}
const keep = (home: Partial<Store.Prefs["home"]>) => { const { order, hidden, tiles } = saved(); Store.setPrefs({ home: { order, hidden, tiles, ...home, v: VERSION } }); };
export function setHome(parts: { id: string; shown: boolean }[]) { keep({ order: parts.map((p) => p.id), hidden: parts.filter((p) => !p.shown).map((p) => p.id) }); }
/** The layout it comes with. */
export const usualHome = (): HomePart[] => HOME.map((h) => ({ id: h.id, name: h.name, shown: !("off" in h) }));

// ---------------- the tiles in "At a glance" ----------------
export const TILES = [{ id: "sleep", name: "Sleep" }, { id: "recovery", name: "Recovery" }, { id: "weight", name: "Weight" }, { id: "food", name: "Food" }, { id: "steps", name: "Steps", off: true }] as const satisfies { id: string; name: string; off?: true }[];
export type TileId = (typeof TILES)[number]["id"];
/* Saved as the ones that aren't as they come: "steps" there means it's on, "sleep" that it's off. */
export function homeTiles(): { id: TileId; name: string; shown: boolean }[] {
  const flipped = saved().tiles;
  return TILES.map((t) => ({ id: t.id, name: t.name, shown: flipped.includes(t.id) === "off" in t }));
}
export function showTile(id: TileId, on: boolean) {
  const t = TILES.find((x) => x.id === id)!, rest = saved().tiles.filter((x) => x !== id);
  keep({ tiles: on === "off" in t ? [...rest, id] : rest });
}
