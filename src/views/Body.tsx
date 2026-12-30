/* Body: you now, as a figure beside your weight and scan numbers. Tap a number and the part it
   measures lights up, with its line underneath. Then blood pressure and check-in tests. */
import { useState } from "react";
import * as Store from "../data/store";
import { BodyFigure, type Lights } from "../components/BodyFigure";
import { Chart } from "../components/Chart";
import { CheckInSheet } from "../components/CheckInSheet";
import { Choice, ICONS, toast, useStore } from "../components/common";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { WeighForm } from "../components/WeighForm";
import { CardHead, type Area, type IconName } from "../components/Widgets";
import { limbsOf } from "../lib/bodyscan";
import { daily } from "../lib/charts";
import { CHECKS, figureText, hoursText, pressureAverage, pressureLevel, pressureNote, resultText, timeText, type CheckKind, type CheckResult } from "../lib/checkins";
import { addDays, dayDate, daysBetween, relativeDate, todayDate } from "../lib/dates";
import { goalWeight } from "../lib/plan";
import { num, signed, weekAverage } from "../lib/training";

type Range = "month" | "plan" | "all";
export function BodyView() {
  useStore();
  const today = todayDate(), plan = Store.planOn(today), all = Store.checkResults();
  const [adding, setAdding] = useState<CheckKind | "any" | null>(null), [range, setRange] = useState<Range>("all"), [want, setPick] = useState("weight");
  const oldest = [...Store.weighIns().map((w) => w.date), ...all.map((c) => c.date)].reduce((a, d) => (d < a ? d : a), today);
  const options: { v: Range; text: string }[] = [{ v: "month", text: "Month" }, ...(plan && plan.startsOn <= today && plan.startsOn > oldest ? [{ v: "plan" as Range, text: "This plan" }] : []), { v: "all", text: "All" }];
  const long = daysBetween(oldest, today) > 31, from = !long || range === "all" ? "" : range === "plan" && plan ? plan.startsOn : addDays(today, -30);
  const of = (k: CheckKind) => all.filter((c) => c.kind === k && c.date >= from), add = (k: CheckKind) => () => setAdding(k), rows = rowsNow(from), pick = rows.some((r) => r.key === want) ? want : rows[0]?.key || "weight";
  return (
    <div className="view section">
      <header className="top"><a className="iconbtn" href="#/progress" aria-label="Back to Progress">{ICONS.back()}</a><h1>Body</h1></header>
      {long && <Choice label="How far back" value={range} options={options} onChange={setRange} />}
      <BodyNow rows={rows} pick={pick} onPick={setPick} scans={Store.checkResults("body_scan")} from={from} />
      {pick === "weight" ? <Weight from={from} today={today} goal={plan && goalWeight(plan)} /> : <Scans pick={pick} mine={of("body_scan")} today={today} />}
      {Store.needsStage1() ? <UpdateNeeded /> : <>
        <button className="btn wide" data-testid="add-scan" onClick={add("body_scan")}>Add a body scan</button>
        <Pressure mine={of("blood_pressure")} all={all} today={today} onAdd={add("blood_pressure")} />
        <Test kind="row" mine={of("row")} today={today} onAdd={add("row")} />
        <Test kind="swim_test" mine={of("swim_test")} today={today} onAdd={add("swim_test")} />
        <Test kind="sleep" mine={of("sleep")} today={today} onAdd={add("sleep")} />
        <button className="btn wide" data-testid="add-check" onClick={() => setAdding("any")}>Add another kind of result</button>
      </>}
      <Before today={today} />
      {adding && <CheckInSheet kind={adding === "any" ? undefined : adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

const oldestFirst = (xs: CheckResult[]) => [...xs].reverse();
const scanPoints = (scans: CheckResult[], key: string) => daily(oldestFirst(scans).flatMap((c) => (c.result[key] == null ? [] : [{ date: c.date, value: c.result[key] }])));
const tenth = (n: number) => Math.round(n * 10) / 10;

// ---------------- you now ----------------
/** What lights up for each number, and what it means. */
const MEANS: Record<string, { lights: Lights; says: string }> = {
  weight: { lights: "all", says: "All of you, not just fat. Water moves it by a kilo or two from day to day, so go by the average." },
  muscle_kg: { lights: "muscle", says: "All the muscle you can train, added up. Lifting and protein hold on to it while you lose fat." },
  fat_kg: { lights: "fat", says: "All your body fat, added up. Everyone needs some." },
  body_fat_pct: { lights: "fat", says: "How much of your weight is fat." },
  visceral_level: { lights: "middle", says: "Fat round the organs in your middle. InBody suggests keeping it under 10." },
  score: { lights: "all", says: "InBody's own score for the whole scan." },
};
interface Row { key: string; value: string; change: string; date: string; scanned?: boolean }
/** Your newest figure for each, and how it's moved in the time you've picked. Weight is always
    there once there's anything to show, as it's the way to the weigh-in box. */
function rowsNow(from: string): Row[] {
  const w = Store.weighIns(), scans = Store.checkResults("body_scan"), shown = w.filter((x) => x.date >= from), first = shown[shown.length - 1];
  const scanned = (field: string, key = field): Row[] => {
    const p = scanPoints(scans, field), last = p[p.length - 1], seen = p.filter((x) => x.date >= from);
    return last ? [{ key, value: figureText(field, tenth(last.value)), change: seen.length > 1 ? signed(last.value - seen[0].value) : "", date: last.date, scanned: true }] : [];
  };
  const rows = ["muscle_kg", "fat_kg", "body_fat_pct", "visceral_level", "score"].flatMap((key) => scanned(key)), avg = w[0] && weekAverage(w, w[0].date)!.avg;
  const weight: Row[] = avg ? [{ key: "weight", value: avg.toFixed(1) + " kg", change: shown.length > 1 ? signed(avg - weekAverage(w, first.date)!.avg) : "", date: w[0].date }] : scanned("weight_kg", "weight");
  return weight.length || !rows.length ? [...weight, ...rows] : [{ key: "weight", value: "–", change: "", date: rows[0].date }, ...rows];
}
function BodyNow({ rows, pick, onPick, scans, from }: { rows: Row[]; pick: string; onPick: (key: string) => void; scans: CheckResult[]; from: string }) {
  const { lights, says } = MEANS[pick], row = rows.find((r) => r.key === pick), withLimbs = scans.find((c) => limbsOf(c.result)), limbs = withLimbs && limbsOf(withLimbs.result), on = pick === "muscle_kg" ? limbs : null;
  return (
    <section className="card in-body" data-testid="body-now">
      <div className="bodynow">
        <BodyFigure lights={lights} limbs={on} room={!!limbs} />
        <div className="bodyrows" role="group" aria-label="What to look at">
          {rows.map((r) => <button key={r.key} aria-pressed={r.key === pick} data-testid={r.key === "weight" ? "body-weight" : "scan-" + r.key} onClick={() => onPick(r.key)}><span>{SHORT[r.key]}{r.change && <i>{r.change}</i>}</span><b>{r.value}</b></button>)}
          {!rows.length ? <p>Your weight and body scan numbers go here.</p> : !scans.length && <p className="dim">Add a body scan and your muscle and fat go here too.</p>}
        </div>
      </div>
      {row && <p className="dim">{on ? "All the muscle you can train, added up. The numbers on the picture are lean weight" + (withLimbs!.date !== row.date ? " from " + dayDate(withLimbs!.date) : "") + ": everything there but fat, so not only muscle." : row.key === "weight" && row.scanned ? "All of you, not just fat. This is from your scan on " + dayDate(row.date) + "." : says}{!(row.key === "weight" && row.scanned) && row.date < from && " This is from " + dayDate(row.date) + "."}</p>}
    </section>
  );
}

/** The 7-day average as a line, with each weigh-in as a dot. */
export function WeightChart({ from, to, today, goal }: { from: string; to?: string; today: string; goal: number | null | undefined }) {
  const w = Store.weighIns(), shown = w.filter((x) => x.date >= from && x.date <= (to || today)).reverse(), line = shown.map((x) => ({ date: x.date, value: weekAverage(w, x.date)!.avg }));
  return (
    <Chart label={"Weight, 7-day average" + (goal ? ", with your goal of " + num(goal) + " kg" : "")} lines={[{ name: "7-day average", area: "body", points: line, dots: shown.map((x) => ({ date: x.date, value: x.kg })) }]} limits={goal ? [{ value: goal, name: "Goal " + num(goal) + " kg" }] : []} least={4} from={to ? from : undefined} to={to}
      say={(d) => { const avg = line.find((p) => p.date === d)!.value, that = shown.find((x) => x.date === d)!.kg; return [avg.toFixed(1) + " kg", "7-day average, " + relativeDate(d, today) + (Math.abs(avg - that) < 0.05 ? "" : ". " + num(that) + (d === today ? " kg this time" : " kg that day"))]; }} />
  );
}
export const toGoal = (kg: number, goal: number) => { const left = Math.round((kg - goal) * 10) / 10; return Math.abs(left) < 0.05 ? "You're at your goal weight." : num(Math.abs(left)) + " kg " + (left > 0 ? "above" : "below") + " your goal."; };
function Weight({ from, today, goal }: { from: string; today: string; goal: number | null | undefined }) {
  const w = Store.weighIns(), shown = w.filter((x) => x.date >= from), [open, setOpen] = useState(false), first = shown[shown.length - 1], last = shown[0];
  const moved = shown.length > 1 ? weekAverage(w, last.date)!.avg - weekAverage(w, first.date)!.avg : null;
  const remove = (date: string, kg: number) => { if (confirm("Delete the weigh-in for " + dayDate(date) + " (" + num(kg) + " kg)? This can't be undone.")) { Store.deleteBodyweight(date); toast("Weigh-in deleted"); } };
  return (
    <section className="card in-body" data-testid="weight-chart"><CardHead icon="scale" title="Weight" />
      {!shown.length ? <p className="dim">{w.length ? "No weigh-ins in this time." : "Log a weigh-in to start the line."}</p> : <>
        <WeightChart from={from} today={today} goal={goal} />
        {(moved != null || !!goal) && <p>{moved != null && signed(moved, " kg").replace(/^./, (x) => x.toUpperCase()) + " since " + dayDate(first.date) + ". "}{goal && toGoal(weekAverage(w, last.date)!.avg, goal)}</p>}
      </>}
      <WeighForm />
      {shown.length > 0 && <button className="btn quiet small lead" data-testid="show-weighins" onClick={() => setOpen(!open)}>{open ? "Hide weigh-ins" : "Show every weigh-in (" + shown.length + ")"}</button>}
      {open && <div className="list tight">{shown.map((x) => <div className="listrow" key={x.date}><span>{dayDate(x.date)}</span><span className="end">{num(x.kg)} kg <button className="iconbtn" aria-label={"Delete the weigh-in for " + dayDate(x.date)} onClick={() => remove(x.date, x.kg)}>{ICONS.bin()}</button></span></div>)}</div>}
    </section>
  );
}

function deleteResult(c: CheckResult) {
  if (confirm("Delete " + CHECKS[c.kind].name.toLowerCase() + ", " + dayDate(c.date) + " (" + resultText(c) + ")? This can't be undone.")) { Store.deleteCheckResult(c); toast("Result deleted"); }
}
const RECENT = 3;
/** Every result of one kind, newest first. */
function Results({ mine, today }: { mine: CheckResult[]; today: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <div className="list tight">{(open ? mine : mine.slice(0, RECENT)).map((c) => (
      <div className="listrow" key={c.id}><span>{c.kind === "body_scan" ? <><b>{relativeDate(c.date, today).replace(/^./, (x) => x.toUpperCase())}</b><span className="dim">{resultText(c)}{c.note && ". " + c.note}</span></> : <><b>{resultText(c)}</b><span className="dim">{relativeDate(c.date, today)}{c.note && ". " + c.note}{pressureNote(c)}</span></>}
        {c.kind === "body_scan" && CHECKS.body_scan.fields.some((f) => f.more && c.result[f.key] != null) && <details><summary className="dim">More from the sheet</summary><span className="dim">{CHECKS.body_scan.fields.filter((f) => f.more && c.result[f.key] != null).map((f) => f.label + " " + figureText(f.key, c.result[f.key])).join(", ")}</span></details>}</span>
        <button className="iconbtn" aria-label={"Delete the " + CHECKS[c.kind].name.toLowerCase() + " result from " + dayDate(c.date)} onClick={() => deleteResult(c)}>{ICONS.bin()}</button></div>
    ))}</div>
    {mine.length > RECENT && <button className="btn quiet small lead" onClick={() => setOpen(!open)}>{open ? "Show fewer" : "Show all " + mine.length}</button>}
  </>;
}

export const SHORT: Record<string, string> = { weight: "Weight", muscle_kg: "Muscle", fat_kg: "Fat", body_fat_pct: "Body fat", weight_kg: "Weight", score: "InBody score", visceral_level: "Visceral fat", bmr_kcal: "At rest" };
/** The line for one of a scan's figures, then the scans themselves. */
function Scans({ pick: key, mine, today }: { pick: string; mine: CheckResult[]; today: string }) {
  const points = scanPoints(mine, key), first = points[0], last = points[points.length - 1], text = (v: number) => figureText(key, tenth(v)), moved = points.length > 1 ? tenth(last.value - first.value) : 0;
  return (
    <section className="card in-body" data-testid="scans"><CardHead icon="body" title={SHORT[key]} />
      {points.length > 1 ? <>
        <Chart label={"Body scans, " + SHORT[key].toLowerCase()} lines={[{ name: SHORT[key], points, area: "body" }]} least={key === "body_fat_pct" ? 4 : key === "visceral_level" ? 3 : 5} text={text} say={(d) => [text(points.find((p) => p.date === d)!.value), relativeDate(d, today)]} />
        <p>{moved ? (moved > 0 ? "Up" : "Down") + " from " + text(first.value) + " on " : "The same as on "}{dayDate(first.date)}.</p>
      </> : <p className="dim">{points.length ? (mine.length > 1 ? "Only one of these scans has this figure." : "One scan so far.") + " Add another and a line starts here." : "No body scan in this time."}</p>}
      <Results mine={mine} today={today} />
      <p className="dim">These machines are thrown by how much you've eaten and drunk. Scan at the same time of day, and trust the trend over any one result.</p>
    </section>
  );
}

function Pressure({ mine, all, today, onAdd }: { mine: CheckResult[]; all: CheckResult[]; today: string; onAdd: () => void }) {
  const inOrder = oldestFirst(mine), line = (k: string) => daily(inOrder.map((c) => ({ date: c.date, value: c.result[k] }))).map((p) => ({ ...p, value: Math.round(p.value) })), top = line("systolic"), bottom = line("diastolic");
  const avg = pressureAverage(all, today), level = avg && pressureLevel(avg.systolic, avg.diastolic);
  return (
    <section className="card in-rest" data-testid="pressure"><CardHead icon="heart" title="Blood pressure" />
      {!mine.length ? <p className="dim">Take it sitting still, morning and evening. The app tells you if it's one to see a GP about.</p> : <>
        {top.length > 1 && <Chart label="Blood pressure, top and bottom number, with the limits for home readings" lines={[{ name: "top number", points: top, area: "rest" }, { name: "bottom number", points: bottom, area: "body" }]} limits={[{ value: 135, name: "High from 135" }, { value: 85, name: "High from 85" }]} whole
          say={(d) => { const n = mine.filter((c) => c.date === d).length; return [top.find((p) => p.date === d)!.value + "/" + bottom.find((p) => p.date === d)!.value, relativeDate(d, today) + (n > 1 ? ", average of " + n : "")]; }} />}
        {avg && <p>Your last {avg.n} readings average <b>{avg.systolic}/{avg.diastolic}</b>.{(level === "high" || level === "very_high") && " That's high. Take these readings to your GP."}</p>}
        <Results mine={mine} today={today} />
      </>}
      <button className="btn wide" data-testid="add-pressure" onClick={onAdd}>Add a reading</button>
    </section>
  );
}

/** What was logged before you started fresh. It's kept, but nothing counts it any more. */
function Before({ today }: { today: string }) {
  const from = Store.dayOne(today), weighed = from ? Store.weighIns(true).filter((w) => w.date < from) : [], others = from ? Store.checkResults(undefined, true).filter((c) => c.date < from) : [], n = weighed.length + others.length;
  if (!n) return null;
  const rows = [...weighed.map((w) => ({ key: "w" + w.date, date: w.date, what: "Weight", text: num(w.kg) + " kg" })), ...others.map((c) => ({ key: c.id, date: c.date, what: CHECKS[c.kind].name, text: resultText(c) }))].sort((a, b) => (a.date < b.date ? 1 : -1));
  return (
    <details className="card in-plain old" data-testid="before"><summary>From before you started ({n})</summary>
      <p className="dim">Kept, but not counted. Your progress starts on {dayDate(from)}.</p>
      <div className="list tight">{rows.map((r) => <div className="listrow" key={r.key}><span>{r.what}<span className="dim">{relativeDate(r.date, today)}</span></span><span className="end">{r.text}</span></div>)}</div>
    </details>
  );
}

const LOOK: Record<"row" | "swim_test" | "sleep", [Area, IconName]> = { row: ["train", "pulse"], swim_test: ["train", "swim"], sleep: ["rest", "moon"] };
/** A row, a swim test or sleep typed in by hand. Nothing shows until there's one to show. */
function Test({ kind, mine, today, onAdd }: { kind: "row" | "swim_test" | "sleep"; mine: CheckResult[]; today: string; onAdd: () => void }) {
  if (!mine.length) return null;
  const value = (c: CheckResult) => (kind === "row" ? c.result.seconds / c.result.metres * 500 : kind === "sleep" ? c.result.hours : c.result.metres);
  const text = (v: number) => (kind === "row" ? timeText(Math.round(v)) : kind === "sleep" ? hoursText(v) : Math.round(v).toLocaleString("en-GB") + " m"), points = daily(oldestFirst(mine).map((c) => ({ date: c.date, value: value(c) })));
  const what = kind === "row" ? "per 500 m" : kind === "sleep" ? "asleep" : "without stopping";
  return (
    <section className={"card in-" + LOOK[kind][0]} data-testid={"test-" + kind}><CardHead icon={LOOK[kind][1]} title={CHECKS[kind].name} />
      {points.length > 1 && <Chart label={CHECKS[kind].name} lines={[{ name: CHECKS[kind].name, points }]} text={text} axis={(v) => (kind === "row" ? timeText(v) : String(v))} least={kind === "row" ? 10 : kind === "sleep" ? 3 : 0} say={(d) => [text(points.find((p) => p.date === d)!.value), what + ", " + relativeDate(d, today) + (kind === "row" ? ". Lower is faster" : "")]} />}
      <Results mine={mine} today={today} />
      <button className="btn wide" onClick={onAdd}>{kind === "sleep" ? "Add a night" : "Add a " + CHECKS[kind].name.toLowerCase()}</button>
    </section>
  );
}
