/* Progress: one dashboard for a week, a month or the whole plan, and the way in to everything
   you can look back at. The sums are in data/figures.ts. */
import { useState } from "react";
import * as Garmin from "../data/garmin";
import * as Review from "../data/review";
import * as Store from "../data/store";
import { musclesIn, burnedOn, eatenOn, foodIn, FULL_DAY_KCAL, hoursAndMinutes, liftsIn, METRICS, averageOf, aimIn, daysIn, firstDay, minutesIn, periodOf, sessionsIn, spanText, stepped, stuckLifts, targetsFor, weekly, weightIn, type Metric, type Period, type SpanKind } from "../data/figures";
import { Chart } from "../components/Chart";
import { Choice, ICONS } from "../components/common";
import { MuscleMap } from "../components/MuscleMap";
import { ReviewCard } from "../components/ReviewCard";
import { ProgrammeLine } from "../components/Widgets";
import { WinList } from "../components/Wins";
import { winsOf } from "../data/wins";
import { bestHref, bestOf, shareHref } from "../data/share";
import { sessionHref, useGarmin } from "../components/Watch";
import { figureText, hoursText, tileText } from "../lib/checkins";
import { addDays, dayDate, isDate, mondayOf, relativeDate, shortDate, todayDate, weekday } from "../lib/dates";
import { goalWeight } from "../lib/plan";
import { BLANK } from "../lib/review";
import { setsText } from "../lib/training";
import { SHORT, signed, toGoal, WeightChart } from "./Body";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
const HUB = [["body", "Body", ICONS.body], ["photos", "Photos", ICONS.camera], ["lifts", "Lifts", ICONS.today], ["history", "History", ICONS.history]] as const;

export function ProgressView({ arg }: { arg: string }) {
  useGarmin();
  const today = todayDate(), [k, d] = arg.split("@"), kind: SpanKind = k === "month" || k === "plan" ? k : "week";
  const p = periodOf(kind, isDate(d) && d < today ? d : today), first = firstDay(), due = Review.dueReview(), plan = Store.planOn(today);
  const go = (to: SpanKind, day?: string) => location.replace("#/progress/" + to + (day && day < today ? "@" + day : ""));
  return (
    <div className="view dash">
      <header className="top"><h1>Progress</h1>{kind !== "plan" && sessionsIn(p.from, p.upTo).length > 0 && <a className="btn small sharebtn" aria-label={"Share this " + kind} data-testid="to-share" href={shareHref(kind, p.from)}>{ICONS.share()}Share</a>}</header>
      {plan && <ProgrammeLine plan={plan} today={today} href="#/plan" />}
      <nav className="hub" aria-label="Look back at">{HUB.map(([to, name, icon]) => <a key={to} className="btn" href={"#/" + to} data-testid={"to-" + to}>{icon()}{name}</a>)}</nav>
      {due && <ReviewCard />}
      <section className="when">
        <Choice label="How long" value={kind} options={[{ v: "week", text: "Week" }, { v: "month", text: "Month" }, { v: "plan", text: Store.basePlan() ? "Plan" : "All" }]} onChange={(v) => go(v, p.now ? undefined : p.to)} />
        <div className="stepline">
          {kind !== "plan" && <button className="iconbtn" aria-label={"The " + kind + " before"} disabled={!first || p.from <= first} onClick={() => go(kind, stepped(p, -1).from)}>{ICONS.back()}</button>}
          <div className="grow center"><h2 data-testid="period">{p.name}</h2><p className="dim">{spanText(p)}</p></div>
          {kind !== "plan" && <button className="iconbtn" aria-label={"The " + kind + " after"} disabled={p.now} onClick={() => go(kind, stepped(p, 1).from)}>{ICONS.right()}</button>}
        </div>
      </section>
      {p.kind === "week" && <Won p={p} />}
      <Training p={p} today={today} />
      {p.kind === "week" && <Muscles p={p} />}
      <Strength p={p} today={today} />
      <Weight p={p} today={today} />
      <Food p={p} />
      <Recovery p={p} />
      <Composition p={p} />
      {!due && !Store.needsStage1() && <LastReview />}
      {Store.isPartial() && <p className="dim">Anything older than 3 months appears once there's signal.</p>}
    </div>
  );
}

/** One part of the dashboard, with the way in to the whole story. */
function Part({ id, title, href, more, children }: { id: string; title: string; href?: string; more?: string; children: React.ReactNode }) {
  return <section data-testid={"dash-" + id}><div className="split"><h2>{title}</h2>{href && <a className="more" href={href}>{more}{ICONS.right()}</a>}</div>{children}</section>;
}
const inThis = (p: Period) => (p.kind === "plan" ? "yet" : p.name === "This week" || p.name === "Last week" ? p.name.toLowerCase() : "in this " + p.kind);
const weekOf = (d: string) => "week of " + shortDate(mondayOf(d));

// ---------------- training ----------------
const TYPES = [["weights", "weights session", "weights sessions"], ["class", "class", "classes"], ["swim", "swim", "swims"], ["cardio", "cardio session", "cardio sessions"]];
function Training({ p, today }: { p: Period; today: string }) {
  const mine = sessionsIn(p.from, p.to), minutes = minutesIn(mine), aim = aimIn(p.from, p.kind === "week" ? p.to : p.upTo), on = new Set(mine.map((w) => w.date));
  const kinds = TYPES.flatMap(([t, one, many]) => { const n = mine.filter((w) => w.type === t).length; return n ? [n + " " + (n === 1 ? one : many)] : []; }).join(", ");
  return (
    <Part id="training" title="Training" href="#/history" more="History">
      <p><b className="bignum">{mine.length}</b> {aim > 0 && p.kind === "week" ? "of " + aim + " sessions" : (mine.length === 1 ? "session" : "sessions") + (aim > 0 ? " of about " + Review.aimText(aim) + (p.now ? " planned by now" : " planned") : "")}</p>
      {mine.length > 0 && <p className="dim">{[minutes && hoursAndMinutes(minutes) + " in all", kinds].filter(Boolean).join(". ")}.</p>}
      {p.kind === "plan" ? <Weeks p={p} mine={mine} /> : (
        <div className="days month" role="img" aria-label={on.size ? "Trained on " + [...on].map((d) => shortDate(d)).join(", ") : "No training days"}>
          {p.kind === "month" && ["M", "T", "W", "T", "F", "S", "S"].map((x, i) => <span key={i} className="dim">{x}</span>)}
          {p.kind === "month" && Array.from({ length: weekday(p.from) - 1 }, (_, i) => <span key={"gap" + i} />)}
          {daysIn(p.from, p.to).map((d) => { const n = mine.filter((w) => w.date === d).length; return <span key={d} className={"day" + (n ? " on" : "") + (d === today ? " now" : "") + (d > today ? " later" : "")}>{p.kind === "month" ? Number(d.slice(8)) : dayDate(d)[0]}</span>; })}
        </div>
      )}
      {p.kind === "week" && mine.length > 0 && <div className="list tight">{mine.map((w) => { const m = Garmin.minutesFor(w); return <a key={w.key} className="listrow" href={w.sessionKey ? sessionHref(w) : "#/log/" + encodeURIComponent(w.key)}><span>{w.title}</span><span className="dim">{dayDate(w.date).split(" ")[0]}{m && ", " + m.n + " min"}</span></a>; })}</div>}
    </Part>
  );
}
/** What went well that week. Good news only, so nothing at all in a quiet one. */
function Won({ p }: { p: Period }) { const wins = winsOf(p.from); return wins.length ? <Part id="wins" title="Wins"><WinList wins={wins} /></Part> : null; }
/** The week's muscle map. Longer spans leave it out: the shades are for a week. */
function Muscles({ p }: { p: Period }) {
  const m = musclesIn(p.from, p.upTo);
  if (!m.total) return null;
  return <Part id="muscles" title="Muscles" href={"#/muscles" + (p.now ? "" : "/" + p.from)} more="See each one"><MuscleMap sets={m.sets} /><p className="dim">An estimate, from the sets you've logged.</p></Part>;
}
function Weeks({ p, mine }: { p: Period; mine: Store.Workout[] }) {
  const weeks: { date: string; value: number }[] = [];
  for (let m = mondayOf(p.from); m <= p.upTo; m = addDays(m, 7)) weeks.push({ date: m, value: mine.filter((w) => w.date >= m && w.date <= addDays(m, 6)).length });
  // The plan's line is only drawn when it asks for the same all the way through.
  const aims = weeks.slice(1, -1).map((w) => aimIn(w.date, addDays(w.date, 6))), same = aims.length > 0 && aims[0] > 0 && aims.every((a) => a === aims[0]);
  if (weeks.length < 2 || !mine.length) return null;
  return <Chart label="Sessions each week" bars={{ name: "Sessions", points: weeks }} limits={same ? [{ value: aims[0], name: "Plan " + aims[0] + " a week" }] : []} span={7} whole list text={(v) => v + (v === 1 ? " session" : " sessions")} axis={String} when={weekOf} say={(d) => { const v = weeks.find((w) => w.date === d)!.value; return [String(v), (v === 1 ? "session, " : "sessions, ") + weekOf(d)]; }} />;
}

// ---------------- strength ----------------
const SHOW = 6;
function Strength({ p, today }: { p: Period; today: string }) {
  const all = liftsIn(p.from, p.upTo), stuck = new Map((p.now ? stuckLifts(today) : []).map((x) => [x.item.name.toLowerCase(), x.weeks])), records = all.filter((l) => l.record).length;
  const said = (l: (typeof all)[number]) => { const n = stuck.get(l.name.toLowerCase()), by = l.change == null ? null : Math.round(l.change * 100); return l.record && p.kind !== "plan" ? <b className="ok">Personal best</b> : n ? "stuck for " + n + " weeks" : by == null ? "first time" : !by ? "same as before" : (by > 0 ? "up " : "down ") + Math.abs(by) + "%"; };
  return (
    <Part id="strength" title="Strength" href="#/lifts" more="All lifts">
      {!all.length ? <p className="dim">No lifts logged {inThis(p)}.</p> : <>
        <div className="list tight">{[...all].sort((a, b) => Number(b.record) - Number(a.record)).slice(0, SHOW).map((l) => {
          const best = l.record && bestOf(l.name, p.from, p.upTo), words = <><span>{l.name}<span className="dim">{setsText([l.best], l.load)}{p.kind !== "week" && ", " + shortDate(l.date)}</span></span><span className="dim">{said(l)}{best && ICONS.share()}</span></>;
          return best ? <a key={l.name} className="listrow" href={bestHref(best)} aria-label={"Share your personal best on " + l.name}>{words}</a> : <div key={l.name} className="listrow">{words}</div>;
        })}</div>
        <p className="dim">{all.length > SHOW && "And " + (all.length - SHOW) + " more. "}{records > SHOW ? records + " personal bests. " : ""}Compares your best set with the time before, for weight and reps together.</p></>}
    </Part>
  );
}

// ---------------- weight ----------------
function Weight({ p, today }: { p: Period; today: string }) {
  const w = weightIn(p.from, p.upTo, p.kind === "week" ? addDays(p.upTo, -7) : undefined), plan = Store.planOn(today), goal = plan && goalWeight(plan), n = Store.weighIns().filter((x) => x.date >= p.from && x.date <= p.upTo).length;
  const chart = p.kind !== "week" && n > 1;
  return (
    <Part id="weight" title="Weight" href="#/body" more="Body">
      {!w || !n ? <p className="dim">No weigh-ins {inThis(p)}.</p> : <>
        {chart ? <WeightChart from={p.from} to={p.upTo} today={today} goal={goal} /> : <p><b className="bignum">{w.kg.toFixed(1)} kg</b> on average</p>}
        <p>{w.change != null && (Math.abs(w.change) < 0.05 ? "No change " : signed(w.change, " kg").replace(/^./, (c) => c.toUpperCase()) + " ") + (p.kind === "plan" ? "since you started. " : p.kind === "month" ? "over the month. " : "on the week before. ")}{goal && toGoal(w.kg, goal)}</p></>}
    </Part>
  );
}

// ---------------- food ----------------
function Food({ p }: { p: Period }) {
  if (Store.needsStage2()) return null;
  const f = foodIn(p.from, p.upTo), today = todayDate(), long = p.kind === "plan", on = Garmin.isOn();
  const full = (d: string) => { const t = d < today ? eatenOn(d) : null; return t && t.kcal >= FULL_DAY_KCAL ? t.kcal : null; }, each = (get: (d: string) => number | null) => daysIn(p.from, p.upTo).flatMap((d) => { const v = get(d); return v == null ? [] : [{ date: d, value: v }]; });
  const eaten = long ? weekly(p.from, p.upTo, full) : each((d) => eatenOn(d)?.kcal ?? null), burned = long ? weekly(p.from, p.upTo, burnedOn) : each(burnedOn);
  const targets = daysIn(p.from, p.upTo).flatMap((d) => targetsFor(d)?.kcal ?? []), target = targets.length && targets.every((t) => t === targets[0]) ? targets[0] : null, gap = f?.both ? f.both.eaten - f.both.burned : 0;
  return (
    <Part id="food" title={on ? "Food and calories burned" : "Food"} href="#/food" more="Food">
      {!eaten.length && !burned.length ? <p className="dim">No food logged {inThis(p)}.</p> : <>
        {f && (f.days > 0 || f.burned) && <dl className="numbers three">
          {f.days > 0 && <div><dt>Eaten<span>{f.target && "target " + n0(f.target.kcal)}</span></dt><dd>{n0(f.kcal)}</dd></div>}
          {(f.both || f.burned) && <div><dt>Burned<span>by your watch</span></dt><dd>{n0(f.both?.burned || f.burned!.kcal)}</dd></div>}
          {f.days > 0 && <div><dt>Protein<span>{f.target && "target " + n0(f.target.protein) + " g"}</span></dt><dd>{n0(f.protein)} g</dd></div>}</dl>}
        <Chart label={"Calories eaten" + (burned.length ? " and burned" : "") + (long ? ", average for each week" : ", day by day")} bars={{ name: "Eaten", points: eaten, area: "food" }} lines={burned.length ? [{ name: "Burned", points: burned, area: "train" }] : []} limits={target ? [{ value: target, name: "Target " + n0(target) }] : []} from={p.from} to={long ? undefined : p.to} span={long ? 7 : 1} list
          text={(v) => n0(v) + " kcal"} axis={n0} when={long ? (d) => "a day, " + weekOf(d) : undefined} />
        {f?.both && <p>You ate {Math.abs(gap) < 50 ? "about what you burned" : <><b>{n0(Math.abs(gap))} kcal a day {gap < 0 ? "less" : "more"}</b> than you burned</>}.</p>}
        <p className="dim">{f?.days ? "Averages from " + f.days + " full " + (f.days === 1 ? "day" : "days") + " of food" + (f.both && f.both.days < f.days ? ", " + f.both.days + " with your watch's figures" : "") + "." : "Averages need a full day of food, which is " + n0(FULL_DAY_KCAL) + " kcal or more."}{f?.burned && " A watch can be a few hundred out, so go by your weight."}</p></>}
      {!on && <p className="dim"><a href="#/garmin">Connect your Garmin</a> to see this against what you burn.</p>}
    </Part>
  );
}

// ---------------- sleep and recovery ----------------
const BARS = ["sleep", "steps"];
function Recovery({ p }: { p: Period }) {
  const [want, setWant] = useState("sleep"), before = p.kind === "plan" ? null : stepped(p, -1), long = p.kind === "plan";
  const all = METRICS.flatMap((m) => { const now = averageOf(m, p.from, p.upTo); return now ? [{ m, now, was: before && averageOf(m, before.from, before.to) }] : []; }), x = all.find((y) => y.m.id === want) || all[0];
  if (!all.length) return <Part id="recovery" title="Sleep and recovery" href="#/garmin" more="Garmin"><p className="dim">{Garmin.isOn() ? "Nothing from your watch " + inThis(p) + "." : <><a href="#/garmin">Connect your Garmin</a> to see your sleep, resting heart rate, HRV and steps.</>}</p></Part>;
  const { m } = x, points = long ? weekly(p.from, p.upTo, m.on) : daysIn(p.from, p.upTo).flatMap((d) => { const v = m.on(d); return v == null ? [] : [{ date: d, value: v }]; });
  const steps = m.id === "steps" ? daysIn(p.from, p.upTo).flatMap((d) => targetsFor(d)?.steps ?? []) : [], line = { name: m.name, points }, bars = BARS.includes(m.id);
  const moved = (y: (typeof all)[number]) => { const by = y.was ? y.now.value - y.was.value : null; return by == null ? y.now.n + (["sleep", "hrv"].includes(y.m.id) ? " night" : " day") + (y.now.n === 1 ? "" : "s") : y.m.id === "sleep" ? (Math.abs(by) < 1 / 12 ? "no change" : (by > 0 ? "up " : "down ") + hoursText(Math.abs(by))) : Math.round(by) === 0 ? "no change" : (by > 0 ? "up " : "down ") + n0(Math.abs(by)); };
  return (
    <Part id="recovery" title="Sleep and recovery" href="#/garmin" more="Garmin">
      <div className="figures" role="group" aria-label="What to chart">{all.map((y) => <button key={y.m.id} aria-pressed={y === x} data-testid={"metric-" + y.m.id} onClick={() => setWant(y.m.id)}><span>{y.m.name}</span><b>{tileText(y.m.text(y.now.value))}</b><span>{moved(y)}</span></button>)}</div>
      <Chart label={m.name + (long ? ", average for each week" : ", day by day")} {...(bars ? { bars: line } : { lines: [line] })} limits={steps.length && steps.every((s) => s === steps[0]) ? [{ value: steps[0], name: "Target " + n0(steps[0]) }] : []} from={p.from} to={long ? undefined : p.to} span={long ? 7 : 1} least={m.least} text={m.text} axis={m.axis} when={long ? weekOf : undefined} list
        say={(d) => [m.text(points.find((q) => q.date === d)!.value), long ? "average, " + weekOf(d) : m.id === "sleep" ? "night to " + relativeDate(d, todayDate()) : relativeDate(d, todayDate())]} />
      <About m={m} p={p} />
    </Part>
  );
}
function About({ m, p }: { m: Metric; p: Period }) {
  const days = daysIn(p.from, p.upTo).flatMap((d) => Garmin.dayOn(d) || []), mean = (get: (g: (typeof days)[number]) => number | undefined) => { const xs = days.flatMap((g) => get(g) ?? []); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0; };
  const deep = mean((g) => g.deep_s), rem = mean((g) => g.rem_s), range = days.filter((g) => g.hrv_from && g.hrv_to).pop();
  const words = m.id === "sleep" ? (deep && rem ? "On average " + hoursText(deep / 3600) + " of it was deep sleep and " + hoursText(rem / 3600) + " was REM, going by your watch." : "") : m.about + (m.id === "hrv" && range ? " Garmin puts your usual range at " + range.hrv_from + " to " + range.hrv_to + " ms." : "");
  return words ? <p className="dim">{words}</p> : null;
}

// ---------------- body composition ----------------
function Composition({ p }: { p: Period }) {
  const scans = Store.checkResults("body_scan"), mine = scans.filter((c) => c.date >= p.from && c.date <= p.upTo), last = mine[0], was = scans.find((c) => c.date < p.from) || (mine.length > 1 ? mine[mine.length - 1] : undefined);
  if (!scans.length) return null;
  return (
    <Part id="composition" title="Body composition" href="#/body" more="Scans">
      {!last ? <p className="dim">No body scan {inThis(p)}. {scans.find((c) => c.date < p.from) && "The one before was on " + dayDate(scans.find((c) => c.date < p.from)!.date) + "."}</p> : <>
        <dl className="numbers three">{["muscle_kg", "fat_kg", "body_fat_pct"].filter((k) => last.result[k] != null).map((k) => <div key={k}><dt>{SHORT[k]}{was?.result[k] != null && <span>{signed(last.result[k] - was.result[k])}</span>}</dt><dd>{figureText(k, last.result[k])}</dd></div>)}</dl>
        <p className="dim">Scanned {relativeDate(last.date, todayDate())}{was && ", compared with " + dayDate(was.date)}.</p></>}
    </Part>
  );
}

function LastReview() {
  const r = Review.reviewFor(Review.latestReview());
  if (r.advice.id === BLANK) return null;
  return <div className="list"><a className="listrow" href="#/review" data-testid="to-review"><span><b>Weekly check-in, {dayDate(r.week).split(" ").slice(1).join(" ")} to {r.over ? shortDate(r.to) : "today"}</b><span className="dim">{r.chosen ? r.chosen : r.advice.title}</span></span><span className="chev">{ICONS.right()}</span></a></div>;
}
