/* Tiles.tsx — the small widgets on Insights. Each has one figure, a small picture of it, and how it
   compares with your own usual or your own target, in words as well as colour. With nothing to go
   on it says so. */
import { useState, type ReactNode } from "react";
import * as Store from "../data/store";
import { lastNight, recoveryTile, weightTile, type Tone } from "../data/call";
import { daysIn, metric, sleepOn, targetsFor, trendFor, usual } from "../data/figures";
import { addWater, drinkMl, foodOn } from "../data/foodList";
import { journey } from "../data/goal";
import type { HomeId } from "../data/home";
import { hoursText, tileText } from "../lib/checkins";
import { addDays, relativeDate } from "../lib/dates";
import { totals } from "../lib/food";
import { aboutWhen, headed, type Journey } from "../lib/goal";
import { weekAverage } from "../lib/training";
import { movedText } from "../lib/trend";
import { CheckInSheet } from "./CheckInSheet";
import { ICONS, Sheet, tie } from "./common";
import { LastWeighed, WeighForm } from "./WeighForm";
import { Against, Chip, GoalBar, MiniBars, Ring, Spark, type Area, type IconName } from "./Widgets";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
const WORD: Record<Tone, string> = { good: "Going well", watch: "Worth a look", plain: "", none: "" };
/** The last so many days of a figure, today at the end. */
const lately = (today: string, days: number, on: (d: string) => number | null) => daysIn(addDays(today, 1 - days), today).map(on);

interface TileProps { id: HomeId; area: Area; icon: IconName; name: string; value: string; /** Small, after the figure. */ unit?: string; text: string; tone?: Tone; go: string | (() => void); picture?: ReactNode; /** Beside the figure instead of under it. */ beside?: ReactNode; extra?: ReactNode }
function Tile({ id, area, icon, name, value, unit, text, tone = "plain", go, picture, beside, extra }: TileProps) {
  const words = name + ": " + (value === "–" ? "" : value + (unit ? " " + unit : "") + ". ") + text + (WORD[tone] ? ". " + WORD[tone] : "");
  const inside = <>
    <span className="tilehead"><Chip icon={icon} /><span>{name}</span>{(tone === "good" || tone === "watch") && <i className={"dot " + tone}>{tone === "good" ? ICONS.check() : "!"}</i>}</span>
    <span className="tilemain">{beside}<span><b>{value}</b>{unit && <i>{unit}</i>}</span></span>
    {picture}
    <span className="tiletext">{tie(text)}</span>
  </>;
  const body = typeof go === "string" ? <a className="tilebody" data-testid={"tile-" + id} href={go} aria-label={words}>{inside}</a> : <button type="button" className="tilebody" data-testid={"tile-" + id} onClick={go} aria-label={words}>{inside}</button>;
  return <div className={"card tile in-" + area}>{body}{extra}</div>;
}
const RECOVERY = "#/progress/recovery", TRAINING = "#/progress/training";

export function SleepTile({ today }: { today: string }) {
  const [open, setOpen] = useState(false), m = metric("sleep"), h = sleepOn(today), u = usual(m, today), by = h != null && u != null ? h - u : null, near = by != null && Math.abs(by) < 0.5, week = lately(today, 7, m.on), known = week.filter((v) => v != null).length > 1;
  const tone: Tone = h == null ? "none" : h < 6 || (by != null && by <= -1.5) ? "watch" : h >= 7 || near ? "good" : "plain";
  const text = h == null ? (Store.needsUpdate() ? "Nothing for last night" : "Tap to add last night") : by == null ? "7 to 9 hours suits most adults" : near ? "About your usual" : hoursText(Math.abs(by)) + (by > 0 ? " more than usual" : " less than usual");
  return <>
    <Tile id="sleep" area="rest" icon="moon" name="Sleep" value={h == null ? "–" : tileText(hoursText(h))} text={text} tone={tone} go={h == null && !Store.needsUpdate() ? () => setOpen(true) : RECOVERY} picture={known && <MiniBars values={week} line={u} />} />
    {open && <CheckInSheet kind="sleep" onClose={() => setOpen(false)} />}
  </>;
}
export function RecoveryTile({ today }: { today: string }) {
  const t = recoveryTile(today), f = lastNight(today), known = f.hrUsual != null || f.hrvUsual != null;
  const picture = t.tone !== "none" && known && <span className="againsts">
    {f.hr != null && <Against name="Heart rate" value={String(Math.round(f.hr))} usual={f.hrUsual} reach={[f.hr, 12]} />}
    {f.hrv != null && <Against name="HRV" value={String(Math.round(f.hrv))} usual={f.hrvUsual} reach={[f.hrv, Math.max(12, (f.hrvUsual || 40) * 0.4)]} />}
  </span>;
  return <Tile id="recovery" area="rest" icon="heart" name="Recovery" value={t.value} text={picture ? "The line is your usual" : t.text} tone={t.tone} go={RECOVERY} picture={picture} />;
}
export function WeightTile({ today }: { today: string }) {
  const [open, setOpen] = useState(false), t = weightTile(today), w = Store.weighIns(), line = [6, 5, 4, 3, 2, 1, 0].flatMap((n) => { const a = weekAverage(w, addDays(today, -7 * n)); return a ? [a.avg] : []; });
  return <>
    <Tile id="weight" area="body" icon="scale" name="Weight" value={t.value} text={t.text} tone={t.tone} go={() => setOpen(true)} picture={line.length > 1 && <Spark values={line} />} />
    {open && <WeightSheet today={today} onClose={() => setOpen(false)} />}
  </>;
}
const PACE: Record<"towards" | "away" | "steady" | "soon", (j: Journey) => string> = { soon: () => "Your pace shows after two weeks", steady: () => "Steady just now", towards: () => "Going the right way, slowly", away: (j) => (j.aWeek! > 0 ? "Up" : "Down") + " a little lately" };
export function GoalTile({ today }: { today: string }) {
  const j = journey(today), kg = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-GB") + " kg";
  if (j.goal == null) return <Tile id="goal" area="body" icon="goal" name="Goal" value="–" text="No goal weight in your plan yet" tone="none" go="#/plan" />;
  if (j.left == null || !j.start) return <Tile id="goal" area="body" icon="goal" name="Goal" value={kg(j.goal)} text="Weigh in to see how far it is" tone="none" go="#/progress" />;
  return <Tile id="goal" area="body" icon="goal" name="Goal" value={j.there ? "You're there" : kg(j.left)} unit={j.there ? undefined : "to go"} text={j.there ? "Within half a kilo of " + kg(j.goal) : j.reach ? "Around " + aboutWhen(j.reach, today) + " at this pace" : PACE[headed(j) || "soon"](j)} tone={j.there ? "good" : "plain"} go="#/progress"
    picture={<GoalBar share={j.share} from={kg(j.start.kg)} to={kg(j.goal)} />} />;
}
export function FoodTile({ today }: { today: string }) {
  const eaten = totals(foodOn(today)), t = targetsFor(today), left = t ? t.kcal - eaten.kcal : 0, none = !eaten.kcal && !eaten.protein, enough = !!t?.protein && eaten.protein >= t.protein;
  if (!t) return <Tile id="food" area="food" icon="food" name="Food" value={none ? "–" : n0(eaten.kcal)} unit={none ? undefined : "kcal"} text={none ? "Nothing logged yet" : Math.round(eaten.protein) + " g protein"} tone={none ? "none" : "plain"} go="#/food" />;
  return <Tile id="food" area="food" icon="food" name="Food" value={n0(Math.abs(left))} unit={left >= 0 ? "kcal left" : "kcal over"} text={Math.round(eaten.protein) + " of " + t.protein + " g protein"} tone={!none && enough && left >= -t.kcal * 0.05 ? "good" : "plain"} go="#/food"
    beside={<Ring share={eaten.kcal / t.kcal} size={46} width={7}>{ICONS.flame()}</Ring>} picture={!!t.protein && <span className="bar"><i style={{ width: Math.min(1, eaten.protein / t.protein) * 100 + "%" }} /></span>} />;
}
export function StepsTile({ today }: { today: string }) {
  const m = metric("steps"), v = m.on(today), t = targetsFor(today)?.steps || null, week = lately(today, 7, m.on);
  if (v == null) return <Tile id="steps" area="train" icon="steps" name="Steps" value="–" text="No watch data today" tone="none" go={TRAINING} />;
  return <Tile id="steps" area="train" icon="steps" name="Steps" value={n0(v)} text={t ? "of " + n0(t) + " today" : "so far today"} tone={t && v >= t ? "good" : "plain"} go={TRAINING} picture={<MiniBars values={week} line={t} />} />;
}
/** Any other figure from the watch: today's, or the latest there is, against your usual. */
function MetricTile({ today, id, icon, name }: { today: string; id: "hr" | "hrv" | "stress" | "battery"; icon: IconName; name: string }) {
  const m = metric(id), v = m.on(today), u = usual(m, today), line = lately(today, 14, m.on), known = line.filter((x): x is number => x != null), by = v != null && u != null ? v - u : null, small = by != null && Math.abs(by) < Math.max(2, u! * 0.06);
  if (v == null) return <Tile id={id} area="rest" icon={icon} name={name} value="–" text="No watch data today" tone="none" go={RECOVERY} />;
  const text = by == null ? "Still learning your usual" : small ? "About your usual" : "Your usual is " + Math.round(u!);
  return <Tile id={id} area="rest" icon={icon} name={name} value={m.text(v)} text={text} go={RECOVERY} tone={by == null || m.soFar ? "plain" : small || by * m.good > 0 ? "good" : "plain"} picture={m.soFar ? <MiniBars values={line.slice(-7)} line={u} /> : <Spark values={known} />} />;
}
export const HrTile = ({ today }: { today: string }) => <MetricTile today={today} id="hr" icon="heart" name="Resting heart rate" />;
export const HrvTile = ({ today }: { today: string }) => <MetricTile today={today} id="hrv" icon="pulse" name="HRV" />;
export const StressTile = ({ today }: { today: string }) => <MetricTile today={today} id="stress" icon="leaf" name="Stress" />;
export const BatteryTile = ({ today }: { today: string }) => <MetricTile today={today} id="battery" icon="battery" name="Body Battery" />;
/** The watch only works this out now and then, so it's the latest one, with its day. */
export function Vo2Tile({ today }: { today: string }) {
  const m = metric("vo2"), t = trendFor(m, today);
  if (!t) return <Tile id="vo2" area="rest" icon="lungs" name="VO2 max" value="–" text="None from your watch yet" tone="none" go={RECOVERY} />;
  return <Tile id="vo2" area="rest" icon="lungs" name="VO2 max" value={m.text(t.now)} text={t.by == null ? "Measured " + relativeDate(t.on, today) : movedText(t.by, m.small, m.by) + " since you started"} tone={t.by != null && t.by >= m.small ? "good" : "plain"} go={RECOVERY} picture={t.points.length > 1 && <Spark values={t.points.map((p) => p.value)} />} />;
}
export function WaterTile({ today }: { today: string }) {
  const ml = foodOn(today).filter((e) => e.meal === "drinks").reduce((n, e) => n + drinkMl(e), 0);
  return <Tile id="water" area="food" icon="drink" name="Drinks" value={ml < 1000 ? n0(ml) : (Math.round(ml / 10) / 100).toLocaleString("en-GB")} unit={ml < 1000 ? "ml" : "litres"} text="6 to 8 glasses suits most people" go="#/food" extra={!Store.needsUpdate() && <button type="button" className="btn small" data-testid="water-add" onClick={() => addWater(today, 250)}>+ 250 ml water</button>} />;
}

/** Weigh in, and see which way it's going. */
export function WeightSheet({ today, onClose }: { today: string; onClose: () => void }) {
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
