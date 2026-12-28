import { useState } from "react";
import * as Store from "../data/store";
import { Choice, ICONS, NumInput, toast, useStore } from "../components/common";
import { CheckInSheet } from "../components/CheckInSheet";
import { lineChart } from "../lib/charts";
import { CHECKS, KINDS, pressureAverage, pressureNote, resultText } from "../lib/checkins";
import { addDays, dayDate, mondayOf, relativeDate, todayDate } from "../lib/dates";
import { goalWeight, unitWord } from "../lib/plan";
import { bestBy, num, type LoggedSet, type Metric } from "../lib/training";

export function ProgressView() {
  useStore();
  return (
    <div className="view">
      <header className="top"><h1>Progress</h1><a className="btn small withicon" href="#/history" data-testid="to-history">{ICONS.history()}History</a></header>
      <WeightChart />
      <Lifts />
      <CheckIns />
      <BestLifts />
    </div>
  );
}

const one = (n: number) => num(Math.round(n * 10) / 10);
function Lifts() {
  const series = Store.exerciseSeries().filter((x) => x.days.some((d) => bestBy("amount", d.sets) || bestBy("weight", d.sets)));
  const [pick, setPick] = useState("");
  const [want, setWant] = useState<Metric>("weight");
  const x = series.find((s) => s.name === pick) || series[0];
  if (!x) return <section><h2>Exercises</h2><p className="dim">Log a weights session and your lifts appear here.</p></section>;

  /** One point a day: your best set by that measure. Pull-ups and dips count your own weight too. */
  const pointsFor = (m: Metric) => x.days.flatMap((d) => {
    const own = x.load === "added" ? Store.bodyweightOn(d.date) : 0;
    if (m === "e1rm" && own == null) return [];
    const sets: LoggedSet[] = x.load === "added" ? d.sets.map((s) => ({ ...s, weight: s.weight ?? 0 })) : d.sets;
    const best = bestBy(m, sets, own || 0);
    return best ? [{ date: d.date, value: best.value, set: best.set }] : [];
  });
  const amountName = x.unit === "seconds" ? "Time" : x.unit === "metres" ? "Distance" : "Reps";
  const options = ([["weight", "Top weight"], ["amount", amountName], ["e1rm", "Est. 1RM"]] as [Metric, string][]).filter(([m]) => pointsFor(m).length && !(m === "e1rm" && x.unit !== "reps")).map(([v, text]) => ({ v, text }));
  const metric = options.some((o) => o.v === want) ? want : options[0]?.v || "amount";
  const points = pointsFor(metric), first = points[0], last = points[points.length - 1], best = points.reduce((a, b) => (b.value > a.value ? b : a));
  const unit = metric === "amount" ? " " + unitWord(x.unit) : " kg", plus = x.load === "added" && metric !== "amount" ? "+" : "";
  const setIs = (p: (typeof points)[number]) => metric === "amount" ? (p.set.weight ? " at " + plus + num(p.set.weight) + " kg" : "") : metric === "e1rm" ? ", from " + plus + num(p.set.weight) + " kg × " + p.set.amount : p.set.amount ? " × " + p.set.amount : "";
  const diff = Math.round((last.value - first.value) * 10) / 10;
  return (
    <section data-testid="lifts"><h2>Exercises</h2>
      <select className="field" value={x.name} aria-label="Exercise" onChange={(e) => setPick(e.target.value)}>{series.map((s) => <option key={s.name}>{s.name}</option>)}</select>
      {options.length > 1 && <Choice label="What to show" value={metric} options={options} onChange={setWant} />}
      <p>Best {plus}{one(best.value)}{unit}{setIs(best)} on {dayDate(best.date)}.{points.length > 1 && " " + (diff === 0 ? "Level with" : one(Math.abs(diff)) + unit + (diff > 0 ? " up on" : " below")) + " your first entry."}</p>
      <div className="chart" dangerouslySetInnerHTML={{ __html: lineChart(points, { label: x.name + ", " + options.find((o) => o.v === metric)?.text.toLowerCase() + " by date", unit }) }} />
      {metric === "e1rm" && <p className="dim">An estimate of the most you could lift once, worked out from sets of 12 or fewer.{x.load === "added" && " It counts your own weight, then shows the added part."} It isn't a tested max.</p>}
    </section>
  );
}

function WeightChart() {
  const w = Store.weighIns(), today = todayDate(), plan = Store.planOn(today);
  const [show, setShow] = useState(false);
  const goal = plan && goalWeight(plan);
  const weeks = new Map<string, number[]>();
  for (const x of w) { const k = mondayOf(x.date); weeks.set(k, (weeks.get(k) || []).concat(x.kg)); }
  // Each week's average sits at the end of that week (or today, for this week).
  const avg = Array.from(weeks, ([k, v]) => ({ date: addDays(k, 6) > today ? today : addDays(k, 6), value: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const now = avg[avg.length - 1], left = now && goal ? Math.round((now.value - goal) * 10) / 10 : null;
  const remove = (date: string, kg: number) => { if (confirm("Delete the weigh-in for " + dayDate(date) + " (" + num(kg) + " kg)? This can't be undone.")) { Store.deleteBodyweight(date); toast("Weigh-in deleted"); } };
  return (
    <section data-testid="weight-chart"><h2>Weight</h2>
      {!w.length ? <p className="dim">Log a weigh-in on the Today screen to start the line.</p> : <>
        <p className="dim">The line is your weekly average. Dots are single weigh-ins.{goal ? " The dashed line is your goal." : ""}</p>
        <div className="chart" dangerouslySetInnerHTML={{ __html: lineChart(avg, { label: "Weekly average weight" + (goal ? ", with your goal of " + num(goal) + " kg" : ""), unit: " kg", faint: w.map((x) => ({ date: x.date, value: x.kg })), target: goal, targetLabel: goal ? "Goal " + num(goal) + " kg" : "" }) }} />
        {left != null && <p>{Math.abs(left) < 0.05 ? "You're at your goal weight." : one(Math.abs(left)) + " kg " + (left > 0 ? "above" : "below") + " your goal."}</p>}
        <button className="btn small" data-testid="show-weighins" onClick={() => setShow(!show)}>{show ? "Hide weigh-ins" : "Show every weigh-in (" + w.length + ")"}</button>
        {show && <div className="list tight">{w.map((x) => <div className="listrow" key={x.date}><span>{dayDate(x.date)}</span><span className="end">{num(x.kg)} kg <button className="link bad" aria-label={"Delete the weigh-in for " + dayDate(x.date)} onClick={() => remove(x.date, x.kg)}>Delete</button></span></div>)}</div>}
      </>}
    </section>
  );
}

const RECENT = 3;
function CheckIns() {
  const today = todayDate(), all = Store.checkResults(), bp = pressureAverage(all, today);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section data-testid="check-results"><h2>Check-in results</h2>
      {!all.length && <p className="dim">Body scans, rows, swim tests and blood pressure go here.</p>}
      {KINDS.map((k) => {
        const mine = all.filter((c) => c.kind === k);
        if (!mine.length) return null;
        return (
          <div key={k}><h3>{CHECKS[k].name}</h3>
            {k === "blood_pressure" && bp && <p>Average of your last {bp.n} readings: <b>{bp.systolic}/{bp.diastolic}</b>.</p>}
            <div className="list tight">{(open === k ? mine : mine.slice(0, RECENT)).map((c) => (
              <div className="listrow" key={c.id}><span><b>{resultText(c)}</b><span className="dim">{relativeDate(c.date, today)}{c.note && ". " + c.note}{pressureNote(c)}</span></span>
                <button className="link bad" aria-label={"Delete the " + CHECKS[k].name.toLowerCase() + " result from " + dayDate(c.date)} onClick={() => { if (confirm("Delete " + CHECKS[k].name.toLowerCase() + ", " + dayDate(c.date) + " (" + resultText(c) + ")? This can't be undone.")) { Store.deleteCheckResult(c); toast("Result deleted"); } }}>Delete</button></div>
            ))}</div>
            {mine.length > RECENT && <button className="btn quiet small" onClick={() => setOpen(open === k ? null : k)}>{open === k ? "Show fewer" : "Show all " + mine.length}</button>}
          </div>
        );
      })}
      <button className="btn wide" data-testid="add-check" onClick={() => setAdding(true)}>Add a result</button>
      {adding && <CheckInSheet onClose={() => setAdding(false)} />}
    </section>
  );
}

function BestLifts() {
  const best = Store.bestLifts();
  const [t, setT] = useState<Record<string, string>>({});
  const save = () => {
    let bad = false;
    for (const l of Store.LIFTS) {
      const v = (t[l.key] || "").trim();
      if (!v) continue;
      const n = Number(v.replace(",", "."));
      if (isFinite(n) && n > 0 && n < 1000) Store.saveOneRepMax(l.key, n); else bad = true;
    }
    if (bad) toast("One of those isn't a weight in kg."); else setT({});
  };
  return (
    <section className="panel"><h2>Best lifts</h2><p className="dim">Your tested one-rep max, for check-in days.</p>
      {Store.LIFTS.map((l) => <label className="inline" key={l.key}><span>{l.name}{best[l.key] && <span className="dim">{best[l.key]!.recordedAt.slice(0, 10)}</span>}</span>
        <NumInput className="field num" value={t[l.key] ?? ""} placeholder={best[l.key] ? num(best[l.key]!.kg) : "kg"} onChange={(v) => setT({ ...t, [l.key]: v })} testId={"best-" + l.key} /></label>)}
      <button className="btn wide" onClick={save} disabled={!Object.values(t).some((v) => v.trim())}>Save best lifts</button>
    </section>
  );
}
