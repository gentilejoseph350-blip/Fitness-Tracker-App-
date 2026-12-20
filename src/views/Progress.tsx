import * as Store from "../data/store";
import { useStore } from "../components/common";
import { LIFT_ORDER } from "../lib/programme";
import { LIFT_NAME, LIFT_TYPE, fmtKg } from "../lib/calc";
import { lineChart } from "../lib/charts";

const COLORS = { squat: "#5B9CFF", bench: "#FFB020", deadlift: "#FF6B6B", pullup: "#46D08A" } as const;

export function ProgressView() {
  useStore();
  return (
    <div className="view view-charts">
      <header className="page-head"><h1>Progress</h1><p className="page-sub">Actual logged weights over the weeks.</p></header>
      {LIFT_ORDER.map((key) => {
        const series = Store.liftSeries(key);
        const addedload = LIFT_TYPE[key] === "addedload";
        const chart = lineChart(series, { color: COLORS[key], liftName: LIFT_NAME[key], prefix: addedload ? "+" : "" });
        const latest = series.length ? (addedload ? "BW +" : "") + fmtKg(series[series.length - 1].kg) + " kg" : "—";
        const best = series.length ? Math.max(...series.map((p) => p.kg)) : null;
        return (
          <section className="chart-card card" key={key}>
            <div className="chart-head">
              <span className="chart-dot" style={{ background: COLORS[key] }} />
              <span className="chart-name">{LIFT_NAME[key]}</span>
              <span className="chart-meta">
                {series.length
                  ? <><span className="cl-latest">latest {latest}</span><span className="cl-best">best {(addedload ? "+" : "") + fmtKg(best)}</span></>
                  : <span className="cl-latest muted">no data</span>}
              </span>
            </div>
            <div dangerouslySetInnerHTML={{ __html: chart }} />
          </section>
        );
      })}
    </div>
  );
}
