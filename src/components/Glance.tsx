/* The small tiles on Today: last night, recovery, weight, food and steps. Each compares you with
   your own usual or your own target, in words as well as colour, and says when there's nothing
   to go on. */
import { useState } from "react";
import * as Store from "../data/store";
import { recoveryTile, weightTile, type Tile, type Tone } from "../data/call";
import { metric, targetsFor, usual, sleepOn } from "../data/figures";
import { foodOn } from "../data/foodList";
import { homeTiles, type TileId } from "../data/home";
import { hoursText, tileText } from "../lib/checkins";
import { totals } from "../lib/food";
import { CheckInSheet } from "./CheckInSheet";
import { ICONS, Sheet, tie } from "./common";
import { LastWeighed, WeighForm } from "./WeighForm";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
const WORD: Record<Tone, string> = { good: "Going well", watch: "Worth a look", plain: "", none: "" };

function sleepTile(today: string): Tile {
  const h = sleepOn(today), u = usual(metric("sleep"), today), by = h != null && u != null ? h - u : null;
  if (h == null) return { value: "–", text: "Nothing for last night. Tap to add it", tone: "none" };
  const near = by != null && Math.abs(by) < 0.5;
  return {
    value: tileText(hoursText(h)), text: by == null ? "7 to 9 hours suits most adults" : near ? "About your usual" : hoursText(Math.abs(by)) + (by > 0 ? " more than usual" : " less than usual"),
    tone: h < 6 || (by != null && by <= -1.5) ? "watch" : h >= 7 || near ? "good" : "plain",
  };
}
function foodTile(today: string): Tile & { bar: number | null } {
  const eaten = totals(foodOn(today)), t = targetsFor(today), left = t ? t.kcal - eaten.kcal : 0, protein = t ? Math.round(eaten.protein) + " of " + t.protein + " g protein" : Math.round(eaten.protein) + " g protein";
  if (!eaten.kcal && !eaten.protein) return { value: t ? n0(t.kcal) + " kcal" : "–", text: t ? "to eat today, with " + t.protein + " g protein" : "Nothing logged yet", tone: "none", bar: t ? 0 : null };
  return t ? { value: n0(Math.abs(left)) + (left >= 0 ? " left" : " over"), text: protein, tone: eaten.protein >= t.protein && left >= -t.kcal * 0.05 ? "good" : "plain", bar: Math.min(1, eaten.kcal / t.kcal) } : { value: n0(eaten.kcal) + " kcal", text: protein, tone: "plain", bar: null };
}
function stepsTile(today: string): Tile & { bar: number | null } {
  const v = metric("steps").on(today), t = targetsFor(today)?.steps || null;
  if (v == null) return { value: "–", text: "No watch data today", tone: "none", bar: null };
  return { value: n0(v), text: t ? "of " + n0(t) + " steps" : "steps so far", tone: t && v >= t ? "good" : "plain", bar: t ? Math.min(1, v / t) : null };
}

export function Glance({ today }: { today: string }) {
  const [open, setOpen] = useState<"sleep" | "weight" | null>(null), shown = homeTiles().filter((t) => t.shown);
  if (!shown.length) return null;
  const tile: Record<TileId, () => { is: Tile & { bar?: number | null }; go: string | (() => void) }> = {
    sleep: () => { const is = sleepTile(today); return { is, go: is.tone === "none" && !Store.needsUpdate() ? () => setOpen("sleep") : "#/progress" }; },
    recovery: () => ({ is: recoveryTile(today), go: "#/progress" }),
    weight: () => ({ is: weightTile(today), go: () => setOpen("weight") }),
    food: () => ({ is: foodTile(today), go: "#/food" }),
    steps: () => ({ is: stepsTile(today), go: "#/progress" }),
  };
  return (
    <section className="glance" aria-label="At a glance">
      {shown.map((t) => {
        const { is, go } = tile[t.id](), inner = <>
          <span className="tilehead">{t.name}<i className={"dot " + is.tone}>{is.tone === "good" ? ICONS.check() : is.tone === "watch" ? "!" : null}</i></span>
          <b>{is.value}</b>{is.bar != null && <span className="bar"><i style={{ width: is.bar * 100 + "%" }} /></span>}<span className="tiletext">{tie(is.text)}</span>
        </>, name = t.name + ": " + (is.value === "–" ? "" : is.value + ". ") + is.text + (WORD[is.tone] ? ". " + WORD[is.tone] : "");
        return typeof go === "string" ? <a key={t.id} className="tile" data-testid={"tile-" + t.id} href={go} aria-label={name}>{inner}</a> : <button key={t.id} className="tile" data-testid={"tile-" + t.id} onClick={go} aria-label={name}>{inner}</button>;
      })}
      {open === "sleep" && <CheckInSheet kind="sleep" onClose={() => setOpen(null)} />}
      {open === "weight" && <WeightSheet today={today} onClose={() => setOpen(null)} />}
    </section>
  );
}
/** Weigh in, and see which way it's going. */
function WeightSheet({ today, onClose }: { today: string; onClose: () => void }) {
  const t = weightTile(today);
  return (
    <Sheet title="Weight" onClose={onClose}>
      <div>{t.tone !== "none" && <p><b>{t.value}</b>. {t.text}.</p>}<LastWeighed /></div>
      <WeighForm />
      <p className="dim">Weight moves a kilo or two from day to day with water, salt and food, so the app goes by your 7-day average. Same scales, first thing, works best.</p>
      <a className="btn wide" href="#/body">Weight and body scans</a>
    </Sheet>
  );
}
