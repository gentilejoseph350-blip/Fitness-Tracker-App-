/* Areas.tsx — the sections behind the cards on Progress: training, strength, recovery and heart,
   and food. Each counts from the day you started. */
import { useState, type ReactNode } from "react";
import * as Garmin from "../data/garmin";
import * as Store from "../data/store";
import { averageOf, daysIn, eatenOn, foodIn, FULL_DAY_KCAL, hoursAndMinutes, metric, METRICS, minutesIn, musclesIn, periodOf, personalBests, sessionsIn, startDay, strengthSince, targetsFor, trendFor, usual, weekly, type Metric, type Strength } from "../data/figures";
import { bestHref, setWords } from "../data/share";
import { Chart } from "../components/Chart";
import { Choice, ICONS, Sheet } from "../components/common";
import { METRIC_ICON, Moved, TrendText } from "../components/AreaCards";
import { MuscleMap, muscleWords } from "../components/MuscleMap";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { CardHead, Chip, Fact, MiniBars, Spark, TYPE_ICON, type Area } from "../components/Widgets";
import { hoursText, tileText } from "../lib/checkins";
import { addDays, dayDate, daysBetween, mondayOf, relativeDate, shortDate, todayDate } from "../lib/dates";
import type { SessionType } from "../lib/plan";
import { Food, Part, Weeks } from "./LookBack";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
function Page({ title, from, children }: { title: string; from?: string; children: ReactNode }) {
  return (
    <div className="view section">
      <header className="top"><a className="iconbtn" href="#/progress" aria-label="Back to Progress">{ICONS.back()}</a><div className="grow"><h1>{title}</h1>{from && <p className="dim">Since {dayDate(from)}</p>}</div></header>
      {children}
    </div>
  );
}
/** A way on to somewhere related. */
const Onward = ({ href, title, text, testId }: { href: string; title: string; text?: string; testId?: string }) => <a className="listrow" href={href} data-testid={testId}><span><b>{title}</b>{text && <span className="dim">{text}</span>}</span><span className="chev">{ICONS.right()}</span></a>;

// ---------------- training ----------------
const KIND: Record<SessionType, [string, string]> = { weights: ["Weights", "sessions"], class: ["Classes", "done"], swim: ["Swims", "done"], cardio: ["Cardio", "sessions"] };
export function TrainingArea() {
  const today = todayDate(), p = periodOf("plan", today), mine = sessionsIn(p.from, today), minutes = minutesIn(mine), monday = mondayOf(today), m = musclesIn(monday, today), [open, setOpen] = useState(false), steps = metric("steps");
  const kinds = (Object.keys(KIND) as SessionType[]).map((k) => ({ k, n: mine.filter((w) => w.type === k).length })).filter((x) => x.n);
  return (
    <Page title="Training" from={p.from}>
      <Part id="training" title="Sessions" area="train" icon="weights" href={"#/progress/week"} more="This week">
        {mine.length > 0 && <p><b className="bignum">{mine.length}</b> {mine.length === 1 ? "session" : "sessions"} since you started</p>}
        {mine.length > 0 && <div className="facts two">{minutes > 0 && <Fact area="train" icon="history" name="Time" value={hoursAndMinutes(minutes)} />}{kinds.map(({ k, n }) => <Fact key={k} area="train" icon={TYPE_ICON[k]} name={KIND[k][0]} value={n} />)}</div>}
        {!mine.length && <p className="dim">Finish a session and it counts here.</p>}
        <Weeks p={p} mine={mine} />
      </Part>
      <MetricCard m={steps} today={today} wide onOpen={() => setOpen(true)} />
      <a className="card in-train" href="#/muscles" data-testid="area-muscles"><CardHead icon="body" title="Muscles this week" more /><MuscleMap sets={m.sets} /><span className="dim">{muscleWords(m.sets)}</span></a>
      <div className="list"><Onward href="#/history" title="Every session" text="Each one, with what you did" testId="to-history" /><Onward href="#/progress/strength" title="Strength" text="How your lifts are going" /></div>
      {open && <MetricSheet m={steps} today={today} onClose={() => setOpen(false)} />}
    </Page>
  );
}

// ---------------- strength ----------------
const BESTS = 5, OTHERS = 6;
export function StrengthArea() {
  const today = todayDate(), from = startDay(today), all = strengthSince(from, today), main = all.filter((l) => l.main), rest = all.filter((l) => !l.main), [more, setMore] = useState(false), bests = personalBests().filter((b) => b.date >= from && b.date <= today);
  const said = (l: Strength) => (l.change == null ? <span className="moved">First time. The next one shows which way it's going</span> : <Moved by={l.change * 100} small={0.5} good={1} words={(v) => Math.round(v) + "%"} after=" since you started" />);
  return (
    <Page title="Strength" from={from}>
      {!all.length && <section className="card in-train"><p>Log a weights session and your lifts show here, from the first time to the latest.</p></section>}
      {main.map((l) => {
        const first = l.points[0], last = l.points[l.points.length - 1];
        return (
          <section key={l.name} className="card in-train" data-testid="strength-lift"><CardHead icon="weights" title={l.name} />
            <Spark values={l.points.map((p) => p.value)} height={46} />
            {l.points.length > 1 && <div className="fromto"><span><b>{setWords(first.set, l.load)}</b><span className="dim">{shortDate(first.date)}</span></span><span><b>{setWords(last.set, l.load)}</b><span className="dim">{relativeDate(last.date, today)}</span></span></div>}
            {l.points.length === 1 && <p><b>{setWords(last.set, l.load)}</b> <span className="dim">{relativeDate(last.date, today)}</span></p>}
            {said(l)}
          </section>
        );
      })}
      {bests.length > 0 && <section className="card in-train" data-testid="area-bests"><CardHead icon="trophy" title="Personal bests" right={<span className="dim">{bests.length}</span>} />
        <div className="list tight">{(more ? bests : bests.slice(0, BESTS)).map((b) => <a key={b.name + b.date + b.tested} className="listrow" href={bestHref(b)} aria-label={"Share your personal best on " + b.name}><span>{b.name}<span className="dim">{relativeDate(b.date, today)}</span></span><span className="dim">{setWords(b.set, b.load)}{ICONS.share()}</span></a>)}</div>
        {bests.length > BESTS && <button className="btn quiet small lead" onClick={() => setMore(!more)}>{more ? "Show fewer" : "Show all " + bests.length}</button>}</section>}
      {rest.length > 0 && <section className="card in-train"><CardHead icon="weights" title={main.length ? "Other lifts" : "Your lifts"} />
        <div className="list tight">{rest.slice(0, OTHERS).map((l) => { const last = l.points[l.points.length - 1]; return <div key={l.name} className="listrow"><span>{l.name}<span className="dim">{setWords(last.set, l.load)}</span></span><span className="dim">{l.change == null ? "first time" : Math.abs(l.change) < 0.005 ? "level" : (l.change > 0 ? "up " : "down ") + Math.round(Math.abs(l.change) * 100) + "%"}</span></div>; })}</div></section>}
      {all.length > 0 && <p className="dim">Compares your best set each time, for weight and reps together. Lighter days are left out.</p>}
      <div className="list"><Onward href="#/lifts" title="Every exercise, charted" text="And your tested one-rep maxes" testId="to-lifts" /></div>
    </Page>
  );
}

// ---------------- recovery and heart ----------------
/** One figure from the watch: where it is now, its line since you started, and which way it's gone. */
function MetricCard({ m, today, wide, onOpen }: { m: Metric; today: string; wide?: boolean; onOpen: () => void }) {
  const t = trendFor(m, today), from = startDay(today), long = daysBetween(from, today) > 34, line = !t ? [] : m.rare ? t.points : long ? weekly(from, today, m.on) : t.points, area: Area = m.id === "steps" ? "train" : "rest";
  return (
    <button type="button" className={"card area in-" + area + (wide ? " wide" : "")} data-testid={"metric-" + m.id} onClick={onOpen}>
      <span className="cardhead"><Chip icon={METRIC_ICON[m.id]} /><span className="areaname">{m.name}</span></span>
      <span className="areafig"><b>{t ? tileText(m.text(t.now)) : "–"}</b>{t && <i>{m.id === "sleep" ? "a night" : m.id === "steps" ? "a day" : m.id === "hr" ? "bpm" : m.id === "hrv" ? "ms" : m.id === "vo2" ? "" : "of 100"}</i>}</span>
      {line.length > 1 && (m.id === "sleep" || m.id === "steps" ? <MiniBars values={line.slice(-12).map((p) => p.value)} height={36} /> : <Spark values={line.map((p) => p.value)} />)}
      <TrendText m={m} t={t} today={today} />
    </button>
  );
}
const SPAN = 28;
/** The same figure in full, day by day or a week at a time, and what it means. */
function MetricSheet({ m, today, onClose }: { m: Metric; today: string; onClose: () => void }) {
  const start = startDay(today), long = daysBetween(start, today) > SPAN, [all, setAll] = useState(false), from = all || !long ? start : addDays(today, 1 - SPAN), each = !all || !long || m.rare, t = trendFor(m, today), u = usual(m, today);
  const points = each ? daysIn(from, today).flatMap((d) => { const v = m.on(d); return v == null ? [] : [{ date: d, value: v }]; }) : weekly(from, today, m.on), bars = m.id === "sleep" || m.id === "steps", line = { name: m.name, points };
  const target = m.id === "steps" ? targetsFor(today)?.steps || null : null, limit = target ? { value: target, name: "Target " + n0(target) } : u != null && !m.rare ? { value: u, name: "Your usual" } : null, a = averageOf(m, from, today);
  const deep = m.id === "sleep" ? parts(from, today) : null, range = m.id === "hrv" ? daysIn(from, today).flatMap((d) => Garmin.dayOn(d) || []).filter((g) => g.hrv_from && g.hrv_to).pop() : null;
  return (
    <Sheet title={m.name} onClose={onClose}>
      {!points.length ? <p>{m.rare ? "Your watch hasn't worked one out since you started." : "Your watch has nothing for this since you started."}</p> : <>
        {t?.was != null && <div className="fromto"><span><b>{m.text(t.was)}</b><span className="dim">{m.rare ? shortDate(t.from) : "your first week"}</span></span><span><b>{m.text(t.now)}</b><span className="dim">{m.rare ? shortDate(t.on) : "last 7 days"}</span></span></div>}
        {long && <Choice label="How far back" value={all ? "all" : "month"} options={[{ v: "month", text: "4 weeks" }, { v: "all", text: "Since you started" }]} onChange={(v) => setAll(v === "all")} />}
        <div className={"in-" + (m.id === "steps" ? "train" : "rest")}><Chart label={m.name + (each ? ", day by day" : ", average for each week")} {...(bars ? { bars: line } : { lines: [line] })} limits={limit ? [limit] : []} from={from} to={today} span={each ? 1 : 7} least={m.least} text={m.text} axis={m.axis} list
          when={each ? undefined : (d) => "week of " + shortDate(d)} say={(d) => [m.text(points.find((q) => q.date === d)!.value), each ? (m.id === "sleep" ? "night to " : "") + relativeDate(d, today) : "average, week of " + shortDate(d)]} /></div>
        {a && a.n > 1 && !m.rare && <p>Average here: <b>{m.text(a.value)}</b>{u != null && ". Your usual: " + m.text(u)}.</p>}
      </>}
      {m.about && <p className="dim">{m.about}{range && " Garmin puts your usual range at " + range.hrv_from + " to " + range.hrv_to + " ms."}</p>}
      {deep && <p className="dim">{deep}</p>}
      {m.id === "sleep" && <p className="dim">7 to 9 hours suits most adults.</p>}
      {u != null && !m.rare && !target && <p className="dim">Your usual is your own average over the 4 weeks before today.</p>}
    </Sheet>
  );
}
/** How much of it was deep sleep and REM, if the watch says. */
function parts(from: string, to: string): string {
  const days = daysIn(from, to).flatMap((d) => Garmin.dayOn(d) || []), mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0), deep = mean(days.flatMap((g) => g.deep_s ?? [])), rem = mean(days.flatMap((g) => g.rem_s ?? []));
  return deep && rem ? "On average " + hoursText(deep / 3600) + " of it was deep sleep and " + hoursText(rem / 3600) + " was REM, going by your watch." : "";
}
export function RecoveryArea() {
  const today = todayDate(), [open, setOpen] = useState<string | null>(null), show = METRICS.filter((m) => m.id !== "steps");
  return (
    <Page title="Recovery and heart" from={startDay(today)}>
      {!Garmin.isOn() && <section className="card in-rest" data-testid="connect"><p>Connect your Garmin to fill these in. Sleep can be typed in as well.</p><a className="btn wide" href="#/garmin">Connect your Garmin</a></section>}
      <div className="areas">{show.map((m) => <MetricCard key={m.id} m={m} today={today} onOpen={() => setOpen(m.id)} />)}</div>
      <p className="dim">Each is your average over the last 7 days. VO2 max is the latest one.</p>
      <div className="list"><Onward href="#/garmin" title="Garmin" text="Activities, and when it last fetched" testId="to-garmin" /></div>
      {open && <MetricSheet m={metric(open)} today={today} onClose={() => setOpen(null)} />}
    </Page>
  );
}

// ---------------- food ----------------
export function FoodArea() {
  const today = todayDate(), p = periodOf("plan", today);
  if (Store.needsStage2()) return <Page title="Food"><UpdateNeeded /></Page>;
  const f = foodIn(addDays(today, -7), today), t = targetsFor(today), protein = weekly(p.from, today, (d) => { const x = d < today ? eatenOn(d) : null; return x && x.kcal >= FULL_DAY_KCAL ? x.protein : null; });
  return (
    <Page title="Food" from={p.from}>
      {f && f.days > 0 && <section className="card in-food"><CardHead icon="food" title="Last 7 days" right={<span className="dim">{f.days} full {f.days === 1 ? "day" : "days"}</span>} />
        <div className="facts two"><Fact area="food" icon="flame" name="Calories a day" value={n0(f.kcal)} note={t ? "target " + n0(t.kcal) : undefined} /><Fact area="food" icon="food" name="Protein a day" value={n0(f.protein) + " g"} note={t?.protein ? "target " + t.protein + " g" : undefined} /></div></section>}
      <Food p={p} brief />
      {protein.length > 1 && <section className="card in-food"><CardHead icon="food" title="Protein each week" />
        <Chart label="Protein a day, average for each week" bars={{ name: "Protein", points: protein, area: "food" }} limits={t?.protein ? [{ value: t.protein, name: "Target " + t.protein + " g" }] : []} span={7} text={(v) => n0(v) + " g"} axis={n0} when={(d) => "a day, week of " + shortDate(mondayOf(d))} list /></section>}
      <div className="list"><Onward href="#/eating" title="How you're eating" text="What's going well, and your target explained" testId="to-eating" /><Onward href="#/food" title="Food diary" text="Log a meal or a drink" /></div>
    </Page>
  );
}
