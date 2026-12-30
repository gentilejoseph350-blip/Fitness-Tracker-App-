/* home.ts — the widgets on Insights: what there is, which ones you've put on, and in what order.
   To add one: a line here in the place it should turn up, what it shows in views/Insights.tsx, and
   its name in server/tools.js so the coach can move it too. */
import type { Area, IconName } from "../components/Widgets";
import * as Store from "./store";

/** `wide` = a whole row. Two of the others share one. `off` = waits in the list until you add it.
    `when` = when it turns up, for one that isn't there every day. */
interface Kind { id: string; name: string; about: string; icon: IconName; area: Area; wide?: true; off?: true; when?: string }
export const HOME = [
  { id: "call", name: "Coach's call", about: "Train, go easy or rest today, and why", icon: "bolt", area: "plain", wide: true, when: "Turns up once there's something to go on." },
  { id: "session", name: "Today's session", about: "What's next in your plan, ready to start", icon: "weights", area: "train", wide: true },
  { id: "week", name: "This week", about: "A box for each day: what you did and what's planned", icon: "plan", area: "train", wide: true },
  { id: "insight", name: "Your day and week", about: "What your own logs and watch say, put together", icon: "bulb", area: "plain", wide: true, when: "Turns up once you've logged something." },
  { id: "sleep", name: "Sleep", about: "Last night, against your usual", icon: "moon", area: "rest" },
  { id: "recovery", name: "Recovery", about: "Resting heart rate and HRV, against your usual", icon: "heart", area: "rest" },
  { id: "weight", name: "Weight", about: "Your 7-day average. Tap it to weigh in", icon: "scale", area: "body" },
  { id: "goal", name: "Goal", about: "How far you've come, and how far is left", icon: "goal", area: "body" },
  { id: "food", name: "Food", about: "What's left to eat today, and your protein", icon: "food", area: "food" },
  { id: "steps", name: "Steps", about: "Today, against your target", icon: "steps", area: "train" },
  { id: "cards", name: "Coach's suggestions", about: "Changes worth making, each with its reason", icon: "coach", area: "plain", wide: true, when: "Turns up when there's something to suggest." },
  { id: "wins", name: "Weekly wins", about: "What's gone well this week", icon: "trophy", area: "train", wide: true, when: "Turns up with your first win of the week." },
  { id: "muscles", name: "Muscle map", about: "Which muscles you've trained this week", icon: "body", area: "train", wide: true },
  { id: "review", name: "Weekly check-in", about: "Your week summed up, with what to do next", icon: "flag", area: "plain", wide: true, when: "Turns up from Sunday to Wednesday." },
  { id: "checkin", name: "Measuring days", about: "What to measure, when your plan says it's time", icon: "ruler", area: "body", wide: true, when: "Turns up a week before one is due." },
  { id: "hr", name: "Resting heart rate", about: "From your watch, over two weeks", icon: "heart", area: "rest", off: true },
  { id: "hrv", name: "HRV", about: "How well you're recovering, from your watch", icon: "pulse", area: "rest", off: true },
  { id: "stress", name: "Stress", about: "Garmin's stress figure for each day", icon: "leaf", area: "rest", off: true },
  { id: "battery", name: "Body Battery", about: "Garmin's estimate of your energy", icon: "battery", area: "rest", off: true },
  { id: "vo2", name: "VO2 max", about: "How fit your heart and lungs are, from your watch", icon: "lungs", area: "rest", off: true },
  { id: "water", name: "Drinks", about: "What you've drunk today, and a button to add water", icon: "drink", area: "food", off: true },
] as const satisfies Kind[];
export type HomeId = (typeof HOME)[number]["id"];
export interface HomePart { id: HomeId; name: string; shown: boolean }
const IDS = HOME.map((h) => h.id) as HomeId[], OFF = HOME.filter((h) => "off" in h).map((h) => h.id as string);
export const homeKind = (id: HomeId): Kind => HOME.find((h) => h.id === id)!;

/* Names a part used to have, so a layout or a card from an old chat still means something. "At a
   glance" was one part with tiles in it. Each tile is a widget of its own now. */
const TILES = ["sleep", "recovery", "weight", "food"], WAS: Record<string, string[]> = { block: ["week"], why: ["insight"], glance: TILES };
export const homeIds = (ids: string[]): string[] => Array.from(new Set(ids.flatMap((id) => WAS[id] || [id])));

/* The layout is saved with the number it was made under. Version 3 is widgets you can drag. One
   from version 2 is carried over: the same order, and whatever was off stays off. Its bigger
   copies of the calories, sleep and weigh-in tiles are gone, so nothing is shown twice. Anything
   older starts from the new order, still leaving out what you'd switched off. */
const VERSION = 3, KEPT_OFF = ["session", "review", "checkin"], COPIES = ["targets", "recovery", "weight"];
function saved(): { order: string[]; hidden: string[] } {
  const h = Store.prefs().home;
  if (h.v >= VERSION) return h;
  if (h.v < 2) return { order: [], hidden: [...OFF, ...h.hidden.filter((x) => KEPT_OFF.includes(x))] };
  const tiles = [...TILES.filter((t) => !h.tiles.includes(t)), ...(h.tiles.includes("steps") ? ["steps"] : [])], put = (ids: string[]) => ids.filter((id) => !COPIES.includes(id)).flatMap((id) => (id === "glance" ? tiles : WAS[id] || [id]));
  return { order: put(h.order), hidden: [...OFF, ...h.hidden.filter((x) => x !== "glance" && x !== "why" && !COPIES.includes(x)), ...(h.hidden.includes("glance") ? tiles : []), ...TILES.filter((t) => h.tiles.includes(t))] };
}
/** Every widget, in your order. One added in a later version turns up in its usual place, and
    stays off if it comes switched off. */
export function homeParts(): HomePart[] {
  const { order, hidden } = saved(), out = homeIds(order).filter((id): id is HomeId => IDS.includes(id as HomeId)), mine = new Set<string>(out);
  IDS.forEach((id, i) => {
    if (out.includes(id)) return;
    const before = IDS.slice(0, i).reverse().find((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, id);
  });
  return out.map((id) => ({ id, name: homeKind(id).name, shown: !hidden.includes(id) && (mine.has(id) || !OFF.includes(id)) }));
}
export function setHome(parts: { id: string; shown: boolean }[]) { Store.setPrefs({ home: { v: VERSION, order: parts.map((p) => p.id), hidden: parts.filter((p) => !p.shown).map((p) => p.id), tiles: [] } }); }
/** The ones on the screen, in a new order. The rest stay in the list. */
export function putInOrder(ids: string[]) { const all = homeParts(); setHome([...ids.flatMap((id) => all.find((p) => p.id === id) || []), ...all.filter((p) => !ids.includes(p.id))]); }
/** Put one on, at the end of what's there, or take it off. */
export function showWidget(id: HomeId, on: boolean) {
  const all = homeParts(), me = { ...all.find((p) => p.id === id)!, shown: on }, rest = all.filter((p) => p.id !== id), last = rest.map((p) => p.shown).lastIndexOf(true);
  setHome(on ? [...rest.slice(0, last + 1), me, ...rest.slice(last + 1)] : all.map((p) => (p.id === id ? me : p)));
}
/** The layout it comes with. */
export const usualHome = (): HomePart[] => HOME.map((h) => ({ id: h.id, name: h.name, shown: !("off" in h) }));
