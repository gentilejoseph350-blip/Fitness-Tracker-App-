import { useState } from "react";
import * as Store from "../data/store";
import { NumInput, toast, useStore } from "../components/common";
import { lineChart } from "../lib/charts";
import { addDays, dayDate, mondayOf, todayDate } from "../lib/dates";
import { num } from "../lib/training";

export function ProgressView() {
  useStore();
  const series = Store.exerciseSeries();
  const [pick, setPick] = useState("");
  const chosen = series.find((x) => x.name === pick) || series[0];
  const first = chosen?.points[0], last = chosen?.points[chosen.points.length - 1];
  const best = chosen && chosen.points.reduce((a, b) => (b.kg > a.kg ? b : a));
  return (
    <div className="view">
      <header className="top"><h1>Progress</h1></header>
      <WeightChart />
      <section><h2>Lifts</h2>
        {!chosen && <p className="dim">Log a weights session and your lifts appear here.</p>}
        {chosen && first && last && best && <>
          <select className="field" value={chosen.name} aria-label="Exercise" onChange={(e) => setPick(e.target.value)}>{series.map((x) => <option key={x.name}>{x.name}</option>)}</select>
          <p>Best {num(best.kg)} kg{best.reps && " × " + best.reps} on {dayDate(best.date)}.{chosen.points.length > 1 && " " + (last.kg === first.kg ? "Level with" : num(Math.abs(last.kg - first.kg)) + " kg " + (last.kg > first.kg ? "up on" : "below")) + " your first entry."}</p>
          <div className="chart" dangerouslySetInnerHTML={{ __html: lineChart(chosen.points, { label: chosen.name + ", heaviest set by date", unit: " kg" }) }} />
        </>}
      </section>
      <BestLifts />
    </div>
  );
}

function WeightChart() {
  const w = Store.weighIns(), today = todayDate();
  const [show, setShow] = useState(false);
  const weeks = new Map<string, number[]>();
  for (const x of w) { const k = mondayOf(x.date); weeks.set(k, (weeks.get(k) || []).concat(x.kg)); }
  // Each week's average sits at the end of that week (or today, for this week).
  const avg = Array.from(weeks, ([k, v]) => ({ date: addDays(k, 6) > today ? today : addDays(k, 6), kg: v.reduce((a, b) => a + b, 0) / v.length })).sort((a, b) => (a.date < b.date ? -1 : 1));
  return (
    <section data-testid="weight-chart"><h2>Weight</h2>
      {!w.length ? <p className="dim">Log a weigh-in on the Today screen to start the line.</p> : <>
        <p className="dim">The line is your weekly average. Dots are single weigh-ins.</p>
        <div className="chart" dangerouslySetInnerHTML={{ __html: lineChart(avg, { label: "Weekly average weight", unit: " kg", faint: w }) }} />
        <button className="btn small" onClick={() => setShow(!show)}>{show ? "Hide weigh-ins" : "Show every weigh-in (" + w.length + ")"}</button>
        {show && <div className="list tight">{w.map((x) => <div className="listrow" key={x.date}><span>{dayDate(x.date)}</span><span>{num(x.kg)} kg</span></div>)}</div>}
      </>}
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
