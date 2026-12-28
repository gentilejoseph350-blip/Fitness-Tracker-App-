/* Body: weight, body scans, blood pressure and check-in tests, each charted over time. */
import { useState } from "react";
import * as Store from "../data/store";
import { Chart } from "../components/Chart";
import { CheckInSheet } from "../components/CheckInSheet";
import { Choice, ICONS, toast, useStore } from "../components/common";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { WeighForm } from "../components/WeighForm";
import { daily } from "../lib/charts";
import { CHECKS, figureText, hoursText, pressureAverage, pressureLevel, pressureNote, resultText, timeText, type CheckKind, type CheckResult } from "../lib/checkins";
import { addDays, dayDate, daysBetween, relativeDate, todayDate } from "../lib/dates";
import { goalWeight } from "../lib/plan";
import { num, weekAverage } from "../lib/training";

type Range = "month" | "plan" | "all";
export function BodyView() {
  useStore();
  const today = todayDate(), plan = Store.planOn(today), all = Store.checkResults();
  const [adding, setAdding] = useState<CheckKind | "any" | null>(null), [range, setRange] = useState<Range>("all");
  const oldest = [...Store.weighIns().map((w) => w.date), ...all.map((c) => c.date)].reduce((a, d) => (d < a ? d : a), today);
  const options: { v: Range; text: string }[] = [{ v: "month", text: "Month" }, ...(plan && plan.startsOn <= today && plan.startsOn > oldest ? [{ v: "plan" as Range, text: "This plan" }] : []), { v: "all", text: "All" }];
  const long = daysBetween(oldest, today) > 31, from = !long || range === "all" ? "" : range === "plan" && plan ? plan.startsOn : addDays(today, -30);
  const of = (k: CheckKind) => all.filter((c) => c.kind === k && c.date >= from), add = (k: CheckKind) => () => setAdding(k);
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" href="#/progress" aria-label="Back to Progress">{ICONS.back()}</a><h1>Body</h1></header>
      {long && <Choice label="How far back" value={range} options={options} onChange={setRange} />}
      <Weight from={from} today={today} goal={plan && goalWeight(plan)} />
      {Store.needsStage1() ? <UpdateNeeded /> : <>
        <Scans mine={of("body_scan")} today={today} onAdd={add("body_scan")} />
        <Pressure mine={of("blood_pressure")} all={all} today={today} onAdd={add("blood_pressure")} />
        <Test kind="row" mine={of("row")} today={today} onAdd={add("row")} />
        <Test kind="swim_test" mine={of("swim_test")} today={today} onAdd={add("swim_test")} />
        <Test kind="sleep" mine={of("sleep")} today={today} onAdd={add("sleep")} />
        <button className="btn wide" data-testid="add-check" onClick={() => setAdding("any")}>Add another kind of result</button>
      </>}
      {adding && <CheckInSheet kind={adding === "any" ? undefined : adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

const oldestFirst = (xs: CheckResult[]) => [...xs].reverse();
export const signed = (n: number, unit = "") => (Math.abs(n) < 0.05 ? "no change" : (n > 0 ? "up " : "down ") + num(Math.round(Math.abs(n) * 10) / 10) + unit);

/** The 7-day average as a line, with each weigh-in as a dot. */
export function WeightChart({ from, to, today, goal }: { from: string; to?: string; today: string; goal: number | null | undefined }) {
  const w = Store.weighIns(), shown = w.filter((x) => x.date >= from && x.date <= (to || today)).reverse(), line = shown.map((x) => ({ date: x.date, value: weekAverage(w, x.date)!.avg }));
  return (
    <Chart label={"Weight, 7-day average" + (goal ? ", with your goal of " + num(goal) + " kg" : "")} lines={[{ name: "7-day average", points: line, dots: shown.map((x) => ({ date: x.date, value: x.kg })) }]} limits={goal ? [{ value: goal, name: "Goal " + num(goal) + " kg" }] : []} least={4} from={to ? from : undefined} to={to}
      say={(d) => { const avg = line.find((p) => p.date === d)!.value, that = shown.find((x) => x.date === d)!.kg; return [avg.toFixed(1) + " kg", "7-day average, " + relativeDate(d, today) + (Math.abs(avg - that) < 0.05 ? "" : ". " + num(that) + (d === today ? " kg this time" : " kg that day"))]; }} />
  );
}
export const toGoal = (kg: number, goal: number) => { const left = Math.round((kg - goal) * 10) / 10; return Math.abs(left) < 0.05 ? "You're at your goal weight." : num(Math.abs(left)) + " kg " + (left > 0 ? "above" : "below") + " your goal."; };
function Weight({ from, today, goal }: { from: string; today: string; goal: number | null | undefined }) {
  const w = Store.weighIns(), shown = w.filter((x) => x.date >= from), [open, setOpen] = useState(false), first = shown[shown.length - 1], last = shown[0];
  const moved = shown.length > 1 ? weekAverage(w, last.date)!.avg - weekAverage(w, first.date)!.avg : null;
  const remove = (date: string, kg: number) => { if (confirm("Delete the weigh-in for " + dayDate(date) + " (" + num(kg) + " kg)? This can't be undone.")) { Store.deleteBodyweight(date); toast("Weigh-in deleted"); } };
  return (
    <section data-testid="weight-chart"><h2>Weight</h2>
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

export const SHORT: Record<string, string> = { muscle_kg: "Muscle", fat_kg: "Fat", body_fat_pct: "Body fat", weight_kg: "Weight", score: "Score", visceral_level: "Visceral fat", bmr_kcal: "At rest" };
function Scans({ mine, today, onAdd }: { mine: CheckResult[]; today: string; onAdd: () => void }) {
  const [want, setWant] = useState("muscle_kg"), inOrder = oldestFirst(mine);
  const points = (key: string) => daily(inOrder.flatMap((c) => (c.result[key] == null ? [] : [{ date: c.date, value: c.result[key] }])));
  const shown = ["muscle_kg", "fat_kg", "body_fat_pct", "weight_kg", "score", "visceral_level"].filter((k) => points(k).length).filter((k, _, ks) => k !== "weight_kg" || ks.length < 3), key = shown.includes(want) ? want : shown[0];
  return (
    <section data-testid="scans"><h2>Body scans</h2>
      {!mine.length ? <p className="dim">Add an InBody or other body scan from a photo of the sheet, a PDF or a file, and see your muscle and fat change over time.</p> : <>
        <div className="figures" role="group" aria-label="What to chart">{shown.map((k) => {
          const p = points(k), last = p[p.length - 1], text = figureText(k, Math.round(last.value * 10) / 10);
          return <button key={k} aria-pressed={k === key} data-testid={"scan-" + k} onClick={() => setWant(k)}><span>{SHORT[k]}</span><b>{text}</b><span>{p.length > 1 ? signed(last.value - p[0].value) : dayDate(last.date)}</span></button>;
        })}</div>
        {points(key).length > 1 && <Chart label={"Body scans, " + SHORT[key].toLowerCase()} lines={[{ name: SHORT[key], points: points(key) }]} least={key === "body_fat_pct" ? 4 : key === "visceral_level" ? 3 : 5} text={(v) => figureText(key, Math.round(v * 10) / 10)} say={(d) => [figureText(key, Math.round(points(key).find((p) => p.date === d)!.value * 10) / 10), SHORT[key] + ", " + relativeDate(d, today)]} />}
        <Results mine={mine} today={today} />
        <p className="dim">These machines are thrown by how much you've eaten and drunk. Scan at the same time of day, and trust the trend over any one result.</p>
      </>}
      <button className="btn wide" data-testid="add-scan" onClick={onAdd}>Add a body scan</button>
    </section>
  );
}

function Pressure({ mine, all, today, onAdd }: { mine: CheckResult[]; all: CheckResult[]; today: string; onAdd: () => void }) {
  const inOrder = oldestFirst(mine), line = (k: string) => daily(inOrder.map((c) => ({ date: c.date, value: c.result[k] }))).map((p) => ({ ...p, value: Math.round(p.value) })), top = line("systolic"), bottom = line("diastolic");
  const avg = pressureAverage(all, today), level = avg && pressureLevel(avg.systolic, avg.diastolic);
  return (
    <section data-testid="pressure"><h2>Blood pressure</h2>
      {!mine.length ? <p className="dim">Take it sitting still, morning and evening. The app tells you if it's one to see a GP about.</p> : <>
        {top.length > 1 && <Chart label="Blood pressure, top and bottom number, with the limits for home readings" lines={[{ name: "top number", points: top }, { name: "bottom number", points: bottom }]} limits={[{ value: 135, name: "High from 135" }, { value: 85, name: "High from 85" }]} whole
          say={(d) => { const n = mine.filter((c) => c.date === d).length; return [top.find((p) => p.date === d)!.value + "/" + bottom.find((p) => p.date === d)!.value, relativeDate(d, today) + (n > 1 ? ", average of " + n : "")]; }} />}
        {avg && <p>Your last {avg.n} readings average <b>{avg.systolic}/{avg.diastolic}</b>.{(level === "high" || level === "very_high") && " That's high. Take these readings to your GP."}</p>}
        <Results mine={mine} today={today} />
      </>}
      <button className="btn wide" data-testid="add-pressure" onClick={onAdd}>Add a reading</button>
    </section>
  );
}

/** A row, a swim test or sleep typed in by hand. Nothing shows until there's one to show. */
function Test({ kind, mine, today, onAdd }: { kind: "row" | "swim_test" | "sleep"; mine: CheckResult[]; today: string; onAdd: () => void }) {
  if (!mine.length) return null;
  const value = (c: CheckResult) => (kind === "row" ? c.result.seconds / c.result.metres * 500 : kind === "sleep" ? c.result.hours : c.result.metres);
  const text = (v: number) => (kind === "row" ? timeText(Math.round(v)) : kind === "sleep" ? hoursText(v) : Math.round(v).toLocaleString("en-GB") + " m"), points = daily(oldestFirst(mine).map((c) => ({ date: c.date, value: value(c) })));
  const what = kind === "row" ? "per 500 m" : kind === "sleep" ? "asleep" : "without stopping";
  return (
    <section data-testid={"test-" + kind}><h2>{CHECKS[kind].name}</h2>
      {points.length > 1 && <Chart label={CHECKS[kind].name} lines={[{ name: CHECKS[kind].name, points }]} text={text} axis={(v) => (kind === "row" ? timeText(v) : String(v))} least={kind === "row" ? 10 : kind === "sleep" ? 3 : 0} say={(d) => [text(points.find((p) => p.date === d)!.value), what + ", " + relativeDate(d, today) + (kind === "row" ? ". Lower is faster" : "")]} />}
      <Results mine={mine} today={today} />
      <button className="btn wide" onClick={onAdd}>{kind === "sleep" ? "Add a night" : "Add a " + CHECKS[kind].name.toLowerCase()}</button>
    </section>
  );
}
