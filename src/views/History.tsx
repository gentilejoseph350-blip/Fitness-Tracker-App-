import * as Store from "../data/store";
import { useStore } from "../components/common";
import { phaseById, template, weekData } from "../lib/programme";
import { LIFT_NAME, LIFT_TYPE, fmtKg } from "../lib/calc";

export function HistoryView() {
  useStore();
  const groups = Store.completedByWeek();
  const bw = Store.bodyweightEntries().filter((b) => b.id);
  return (
    <div className="view view-history">
      <header className="page-head"><h1>History</h1><p className="page-sub">Everything you've logged, newest week first.</p></header>
      {!groups.length && (
        <div className="empty card"><div className="empty-big">No sessions logged yet</div>
          <p>Complete a session on the Week screen and it'll show up here with your weights and notes.</p></div>
      )}
      {groups.map((g) => {
        const wk = weekData(g.week);
        const ph = phaseById(wk.phase);
        return (
          <section className="hist-week" key={g.week}>
            <div className="hist-week-head"><span className="hw-num">Week {g.week}</span><span className="hw-ph">{ph.name} · {wk.label}</span></div>
            {g.items.map((it) => {
              const tpl = template(wk.phase, it.slot);
              let right;
              if (tpl.mainLift) {
                const w = Store.mainWeight(it.id);
                const reps = Store.repsSummary(it.id);
                right = w != null
                  ? <span className="hist-wt">{(LIFT_TYPE[tpl.mainLift] === "addedload" ? "BW +" : "") + fmtKg(w)}kg{reps && <span className="hist-reps">{reps}</span>}</span>
                  : <span className="hist-wt cond">Done</span>;
              } else {
                right = <span className="hist-wt cond">{tpl.conditioning && tpl.conditioning.formats.length > 1 ? "Format " + (it.w.conditioningFormat || 1) : "Done"}</span>;
              }
              return (
                <div className="hist-item" key={it.id}>
                  <span className="slot tiny">{it.slot}</span>
                  <div className="hist-mid">
                    <div className="hist-name">{tpl.mainLift ? LIFT_NAME[tpl.mainLift] : tpl.name}</div>
                    <div className="hist-sub">{tpl.name}</div>
                    {it.w.notes && <div className="hist-notes">{it.w.notes}</div>}
                  </div>
                  {right}
                </div>
              );
            })}
          </section>
        );
      })}
      {bw.length > 0 && (
        <section className="hist-week" data-testid="bodyweight-history">
          <div className="hist-week-head"><span className="hw-num">Bodyweight</span><span className="hw-ph">{bw.length} entries</span></div>
          {bw.slice(0, 60).map((b) => (
            <div className="hist-item" key={b.measuredOn}>
              <div className="hist-mid"><div className="hist-name">{b.measuredOn}</div></div>
              <span className="hist-wt">{b.weight} kg</span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
