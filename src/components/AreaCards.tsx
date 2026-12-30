/* AreaCards.tsx — the big cards on Progress. Each one opens a section, and says how that part has
   gone since you started. */
import type { ReactNode } from "react";
import * as Garmin from "../data/garmin";
import * as Store from "../data/store";
import { aimIn, eatenOn, foodIn, FULL_DAY_KCAL, hoursAndMinutes, metric, METRICS, minutesIn, scanTrend, sessionsIn, startDay, strengthSince, targetsFor, trendFor, weekly, type Metric } from "../data/figures";
import { apart, photosByDay } from "../data/photos";
import { tileText } from "../lib/checkins";
import { addDays, dayDate, daysBetween, mondayOf, relativeDate, shortDate } from "../lib/dates";
import { movedText, way, type Trend } from "../lib/trend";
import { ICONS, tie } from "./common";
import { CardHead, MiniBars, Spark, type Area, type IconName } from "./Widgets";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB"), one = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-GB");
export const METRIC_ICON: Record<string, IconName> = { sleep: "moon", hr: "heart", hrv: "pulse", vo2: "lungs", steps: "steps", stress: "leaf", battery: "battery" };

/** Which way something has gone, as an arrow and in words. Green only when that's the good way. */
export function Moved({ by, small, good, words, after = "" }: { by: number; small: number; good: 1 | -1 | 0; words: (v: number) => string; after?: string }) {
  const w = way(by, small);
  return <span className={"moved" + (w && w === good ? " good" : "")}>{w !== 0 && <span className={"arrow" + (w < 0 ? " fall" : "")} aria-hidden="true">{ICONS.send()}</span>}{movedText(by, small, words)}{w !== 0 && after}</span>;
}
/** What to say under a figure: how far it's moved, or why it can't say yet. */
export function TrendText({ m, t, today, short }: { m: Metric; t: Trend | null; today: string; short?: boolean }) {
  if (!t) return <span className="moved">{m.rare ? "None yet" : "Nothing yet"}</span>;
  if (daysBetween(t.on, today) > 7 && !m.rare) return <span className="moved">last on {shortDate(t.on)}</span>;
  if (t.by == null) return <span className="moved">{m.rare ? shortDate(t.on) : short ? "so far" : "Trend after two weeks"}</span>;
  return <Moved by={t.by} small={m.small} good={m.good} words={m.by} after={short ? "" : " since you started"} />;
}

function AreaCard({ id, area, icon, name, href, wide, children }: { id: string; area: Area; icon: IconName; name: string; href: string; wide?: boolean; children: ReactNode }) {
  return <a className={"card area in-" + area + (wide ? " wide" : "")} href={href} data-testid={"to-" + id}><CardHead icon={icon} title={name} more />{children}</a>;
}
const Figure = ({ value, unit }: { value: string; unit?: string }) => <span className="areafig"><b>{value}</b>{unit && <i>{unit}</i>}</span>;

const BARS = 8;
function TrainingCard({ today, from }: { today: string; from: string }) {
  const mine = sessionsIn(from, today), minutes = minutesIn(mine), steps = trendFor(metric("steps"), today);
  const weeks = Array.from({ length: BARS }, (_, i) => addDays(mondayOf(today), -7 * (BARS - 1 - i))).filter((m) => addDays(m, 6) >= from), counts = weeks.map((m) => mine.filter((w) => w.date >= m && w.date <= addDays(m, 6)).length);
  const aims = weeks.map((m) => aimIn(m, addDays(m, 6))), aim = aims[aims.length - 1];
  return (
    <AreaCard id="training" area="train" icon="weights" name="Training" href="#/progress/training" wide>
      <div className="areasplit">
        <span>{mine.length ? <><Figure value={n0(mine.length)} unit={mine.length === 1 ? "session" : "sessions"} /><span className="dim">{tie((minutes ? hoursAndMinutes(minutes) + " in all" : "") || "since " + dayDate(from))}</span></> : <><Figure value="–" /><span className="dim">Your first session goes here</span></>}</span>
        {mine.length > 0 && weeks.length > 1 && <span className="areabars"><MiniBars values={counts.map((n) => n || null)} line={aims.every((a) => a === aim) ? aim : null} height={48} /><span className="barkey">Each week</span></span>}
      </div>
      {steps && <span className="arealine">{ICONS.steps()}<span><b>{n0(steps.now)}</b> steps a day</span><TrendText m={metric("steps")} t={steps} today={today} short /></span>}
    </AreaCard>
  );
}
function StrengthCard({ today, from }: { today: string; from: string }) {
  const all = strengthSince(from, today), some = all.filter((l) => l.change != null), main = some.some((l) => l.main) ? some.filter((l) => l.main) : some, top = main.length ? main.reduce((a, b) => (b.change! > a.change! ? b : a)) : null, up = main.filter((l) => l.change! >= 0.005).length;
  return (
    <AreaCard id="strength" area="train" icon="bolt" name="Strength" href="#/progress/strength">
      {!top ? <><Figure value="–" /><span className="dim">{all.length ? "Do a lift twice and it shows here" : "Your lifts go here"}</span></> : <>
        <Figure value={(top.change! >= 0.005 ? "+" : "") + Math.round(top.change! * 100) + "%"} unit={top.name.toLowerCase()} />
        <Spark values={top.points.map((p) => p.value)} />
        <span className="dim">{up} of {main.length} {main[0].main ? "main lifts" : "lifts"} up</span></>}
    </AreaCard>
  );
}
function BodyCard({ today }: { today: string }) {
  const fat = scanTrend("body_fat_pct", today), muscle = scanTrend("muscle_kg", today);
  return (
    <AreaCard id="body" area="body" icon="body" name="Body" href="#/body">
      {!fat && !muscle ? <><Figure value="–" /><span className="dim">Add a body scan to see your fat and muscle</span></> : <>
        {fat ? <Figure value={one(fat.now) + "%"} unit="body fat" /> : <Figure value={one(muscle!.now) + " kg"} unit="muscle" />}
        <Spark values={(fat || muscle!).points.map((p) => p.value)} />
        {(fat || muscle)!.by != null ? <Moved by={(fat || muscle)!.by!} small={0.3} good={fat ? -1 : 1} words={(v) => one(v) + (fat ? "" : " kg")} after=" since you started" /> : <span className="dim">Scanned {relativeDate((fat || muscle)!.on, today)}</span>}
        {fat && muscle?.by != null && <span className="dim">Muscle {movedText(muscle.by, 0.3, (v) => one(v) + " kg").toLowerCase()}</span>}</>}
    </AreaCard>
  );
}
const SIX = ["sleep", "hr", "hrv", "vo2", "stress", "battery"], BRIEF: Record<string, string> = { hr: "Resting heart" };
function RecoveryCard({ today }: { today: string }) {
  const all = METRICS.filter((m) => SIX.includes(m.id)).map((m) => ({ m, t: trendFor(m, today) }));
  return (
    <AreaCard id="recovery" area="rest" icon="heart" name="Recovery and heart" href="#/progress/recovery" wide>
      {all.every((x) => !x.t) ? <span className="dim">{Garmin.isOn() ? "Nothing from your watch since you started." : "Connect your Garmin to see your sleep, resting heart rate, HRV, VO2 max, stress and Body Battery."}</span>
        : <span className="minis">{all.map(({ m, t }) => <span key={m.id} className="mini"><span>{BRIEF[m.id] || m.name}</span><b>{t ? tileText(m.text(t.now)) : "–"}</b><TrendText m={m} t={t} today={today} short /></span>)}</span>}
    </AreaCard>
  );
}
function FoodCard({ today, from }: { today: string; from: string }) {
  const f = Store.needsStage2() ? null : foodIn(addDays(today, -7), today), t = targetsFor(today), full = (d: string) => { const x = d < today ? eatenOn(d) : null; return x && x.kcal >= FULL_DAY_KCAL ? x.kcal : null; }, weeks = Store.needsStage2() ? [] : weekly(from, today, full).slice(-6);
  const near = f?.days && t ? f.kcal - t.kcal : null;
  return (
    <AreaCard id="food" area="food" icon="food" name="Food" href="#/progress/food">
      {!f?.days ? <><Figure value="–" /><span className="dim">Log a full day of food and your average shows here</span></> : <>
        <Figure value={n0(f.kcal)} unit="kcal a day" />
        {weeks.length > 1 && <MiniBars values={weeks.map((w) => w.value)} line={t?.kcal} height={34} />}
        <span className="dim">{near == null ? "" : Math.abs(near) <= t!.kcal * 0.05 ? "On target. " : n0(Math.abs(near)) + (near < 0 ? " under" : " over") + " your target. "}{n0(f.protein)} g protein</span></>}
    </AreaCard>
  );
}
function PhotosCard({ today }: { today: string }) {
  const days = photosByDay(Store.rows("photos").filter((p) => p.date >= Store.dayOne(today))), first = days[days.length - 1], last = days[0];
  return (
    <AreaCard id="photos" area="body" icon="camera" name="Photos" href="#/photos">
      {!days.length ? <><Figure value="–" /><span className="dim">They show changes the scales miss. Only you can see them</span></>
        : days.length === 1 ? <><Figure value="1" unit="day" /><span className="dim">Taken {relativeDate(last.date, today)}. Another in 4 weeks and you can compare</span></>
        : <><Figure value={apart(first.date, last.date).split(" ")[0]} unit={apart(first.date, last.date).split(" ")[1] + " apart"} /><span className="dim">First {shortDate(first.date)}, latest {shortDate(last.date)}</span></>}
    </AreaCard>
  );
}
/** The last four weeks as a small calendar: lit where you trained. */
function HistoryCard({ today }: { today: string }) {
  const start = addDays(mondayOf(today), -21), on = new Set(sessionsIn(start, today).map((w) => w.date)), last = Store.workoutsNewestFirst().find((w) => w.completed && !w.legacy);
  return (
    <AreaCard id="history" area="plain" icon="history" name="History" href="#/history" wide>
      <div className="areasplit">
        <span>{last ? <><b>{last.title}</b><span className="dim">{relativeDate(last.date, today).replace(/^./, (c) => c.toUpperCase())}. Everything you've done is here</span></> : <span className="dim">Finished sessions go here</span>}</span>
        {on.size > 0 && <span className="fourweeks" aria-hidden="true">{Array.from({ length: 28 }, (_, i) => addDays(start, i)).map((d) => <i key={d} className={(on.has(d) ? "on" : d > today ? "later" : "") + (d === today ? " now" : "")} />)}</span>}
      </div>
    </AreaCard>
  );
}

export function AreaCards({ today }: { today: string }) {
  const from = startDay(today);
  return (
    <div className="areas" data-testid="areas">
      <TrainingCard today={today} from={from} />
      <StrengthCard today={today} from={from} /><BodyCard today={today} />
      <RecoveryCard today={today} />
      <FoodCard today={today} from={from} /><PhotosCard today={today} />
      <HistoryCard today={today} />
    </div>
  );
}
