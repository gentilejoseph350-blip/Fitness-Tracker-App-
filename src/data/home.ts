/* home.ts — the parts of the Today screen, and which ones you've chosen to see, in what order.
   To add one: a line here, and what it shows in views/Today.tsx. */
import * as Store from "./store";

export const HOME = [
  { id: "targets", name: "Calories, protein and steps" },
  { id: "session", name: "Today's session" },
  { id: "recovery", name: "Sleep and recovery" },
  { id: "review", name: "Weekly check-in" },
  { id: "block", name: "This fortnight" },
  { id: "checkin", name: "Check-ins" },
  { id: "weight", name: "Weight" },
] as const;
export type HomeId = (typeof HOME)[number]["id"];
export interface HomePart { id: HomeId; name: string; shown: boolean }

/** Every part, in your order. One added in a later version turns up in its usual place. */
export function homeParts(): HomePart[] {
  const { order, hidden } = Store.prefs().home, ids = HOME.map((h) => h.id) as HomeId[];
  const out = Array.from(new Set(order)).filter((id): id is HomeId => ids.includes(id as HomeId));
  ids.forEach((id, i) => {
    if (out.includes(id)) return;
    const before = ids.slice(0, i).reverse().find((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id);
  });
  return out.map((id) => ({ id, name: HOME.find((h) => h.id === id)!.name, shown: !hidden.includes(id) }));
}
export function setHome(parts: { id: string; shown: boolean }[]) {
  Store.setPrefs({ home: { order: parts.map((p) => p.id), hidden: parts.filter((p) => !p.shown).map((p) => p.id) } });
}
