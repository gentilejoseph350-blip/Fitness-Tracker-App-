import * as Store from "../data/store";
import { ICONS, useStore } from "../components/common";
import { dayDate, longDate } from "../lib/dates";
import { setsText } from "../lib/training";

const exercises = (w: Store.Workout) => Array.from(new Set(Store.workoutSets(w.key).filter((e) => w.legacy || e.done).map((e) => e.exercise)));
const loadOf = (w: Store.Workout, name: string) => w.snapshot?.items.find((i) => i.name === name)?.load || (/pull-?up/i.test(name) ? "added" : "kg");

export function HistoryView() {
  useStore();
  const all = Store.workoutsNewestFirst().filter(Store.hasContent);
  const now = all.filter((w) => !w.legacy), old = all.filter((w) => w.legacy);
  const active = Store.basePlan()?.id;
  const row = (w: Store.Workout) => {
    const names = exercises(w);
    const here = w.planVersion === "plan:" + active && w.sessionKey;
    return (
      <a key={w.key} className="listrow" href={here ? "#/session/" + encodeURIComponent(w.sessionKey!) : "#/log/" + encodeURIComponent(w.key)}>
        <span><b>{w.title}</b><span className="dim">{dayDate(w.date)}{w.minutes && ", " + w.minutes + " min"}{w.effort && ", " + (w.effort === "grind" ? "a grind" : w.effort)}{!w.completed && ", not finished"}</span>
          {names.slice(0, 2).map((n) => <span className="dim" key={n}>{n}: {setsText(Store.loggedSets(w, n), loadOf(w, n))}</span>)}
          {w.notes && <span className="quote">{w.notes}</span>}</span><span className="chev">{ICONS.right()}</span>
      </a>
    );
  };
  return (
    <div className="view">
      <header className="top"><h1>History</h1></header>
      {!now.length && <p className="dim">Finished sessions show up here.</p>}
      <div className="list">{now.map(row)}</div>
      {old.length > 0 && <details className="old" data-testid="old-plan"><summary>Old 40-week programme <span className="dim">{old.length} session{old.length === 1 ? "" : "s"}</span></summary><div className="list">{old.map(row)}</div></details>}
    </div>
  );
}

/** Read-only view of a session from an earlier plan. */
export function LogView({ id }: { id: string }) {
  useStore();
  const w = Store.workout(id);
  if (!w) return <div className="view"><p>That session isn't here. <a href="#/history">Back to History</a></p></div>;
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" aria-label="Back" href="#/history">{ICONS.back()}</a><div className="grow"><h1>{w.title}</h1><p className="dim">{longDate(w.date)}</p></div></header>
      <div className="list">{exercises(w).map((n) => <div className="listrow" key={n}><span><b>{n}</b><span className="dim">{setsText(Store.loggedSets(w, n), loadOf(w, n))}</span></span></div>)}</div>
      {w.conditioningFormat && <p>Conditioning, format {w.conditioningFormat}</p>}
      {w.notes && <p className="quote">{w.notes}</p>}
    </div>
  );
}
