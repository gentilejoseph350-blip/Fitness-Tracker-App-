import { useState } from "react";
import * as Store from "../data/store";
import { Chart } from "../components/Chart";
import { Choice, ICONS, NumInput, toast, useStore } from "../components/common";
import { photosByDay } from "../data/photos";
import { CHECKS, resultText } from "../lib/checkins";
import { dayDate, relativeDate, todayDate } from "../lib/dates";
import { unitWord } from "../lib/plan";
import { bestBy, num, weekAverage, type LoggedSet, type Metric } from "../lib/training";

export function ProgressView() {
  useStore();
  return (
    <div className="view">
      <header className="top"><h1>Progress</h1><a className="btn small withicon" href="#/history" data-testid="to-history">{ICONS.history()}History</a></header>
      <Links />
      <Lifts />
      <BestLifts />
    </div>
  );
}

function Links() {
  const today = todayDate(), avg = weekAverage(Store.weighIns(), today), latest = Store.checkResults()[0], days = photosByDay(Store.rows("photos"));
  const body = [avg && avg.avg.toFixed(1) + " kg this week", latest && CHECKS[latest.kind].name.toLowerCase() + " " + relativeDate(latest.date, today) + ": " + resultText(latest)].filter(Boolean).join(", ");
  return (
    <div className="list">
      <a className="listrow" href="#/body" data-testid="to-body"><span><b>Body</b><span className="dim">{body || "Weight, body scans, blood pressure and check-ins"}</span></span><span className="chev">{ICONS.right()}</span></a>
      <a className="listrow" href="#/photos" data-testid="to-photos"><span><b>Photos</b><span className="dim">{days.length ? days.length + (days.length === 1 ? " day" : " days") + ", last on " + dayDate(days[0].date) : "Private, and side by side over time"}</span></span><span className="chev">{ICONS.right()}</span></a>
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
      <Chart label={x.name + ", " + options.find((o) => o.v === metric)?.text.toLowerCase() + " by date"} lines={[{ name: options.find((o) => o.v === metric)?.text || x.name, points }]} text={(v) => plus + one(v) + unit} list
        say={(d) => { const p = points.find((q) => q.date === d)!; return [plus + one(p.value) + unit + (metric === "weight" && p.set.amount ? " × " + p.set.amount : ""), relativeDate(d, todayDate()) + (metric === "weight" ? "" : setIs(p))]; }} />
      {metric === "e1rm" && <p className="dim">An estimate of the most you could lift once, worked out from sets of 12 or fewer.{x.load === "added" && " It counts your own weight, then shows the added part."} It isn't a tested max.</p>}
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
