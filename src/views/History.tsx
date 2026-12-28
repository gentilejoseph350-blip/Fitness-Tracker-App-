import { useState } from "react";
import * as Garmin from "../data/garmin";
import * as Store from "../data/store";
import { hoursAndMinutes, minutesIn } from "../data/figures";
import { ICONS, useStore } from "../components/common";
import { useGarmin, watchText } from "../components/Watch";
import { addDays, dayDate, daysBetween, longDate, mondayOf, shortDate, todayDate } from "../lib/dates";
import { unitWord } from "../lib/plan";
import { setsText } from "../lib/training";
import { askToDelete } from "./Session";

const WEEKS = 8;
const FELT = { easy: "easy", solid: "solid", grind: "a grind" };

/** One exercise and its sets, with any set notes underneath. */
function Did({ w, name }: { w: Store.Workout; name: string }) {
  const plain = setsText(Store.loggedSets(w, name), Store.loadOf(w, name));
  const text = /^[\d, ]+$/.test(plain) ? plain + " " + unitWord(Store.setsOf(w.key, name)[0].unit) : plain;   // "6" alone says nothing
  return (
    <span className="did">{name}{text.replace(/[✓, ]/g, "") && ": " + text}
      {Store.setsOf(w.key, name).filter((e) => e.note.trim()).map((e) => <span className="quote" key={e.index}>Set {e.index + 1}: {e.note.trim()}</span>)}</span>
  );
}

export function HistoryView() {
  useGarmin();
  const today = todayDate();
  const [shown, setShown] = useState(WEEKS);
  const all = Store.workoutsNewestFirst().filter(Store.hasContent);
  const now = all.filter((w) => !w.legacy), old = all.filter((w) => w.legacy);
  const active = Store.basePlan()?.id;
  // A session that isn't in any plan can always be opened and changed.

  const row = (w: Store.Workout) => {
    const m = Garmin.minutesFor(w), watch = watchText(w), here = (w.planVersion === "plan:" + active || Store.isExtra(w)) && w.sessionKey;
    return (
      <a key={w.key} className="listrow" href={here ? "#/session/" + encodeURIComponent(w.sessionKey!) : "#/log/" + encodeURIComponent(w.key)}>
        <span><b>{w.title}</b><span className="dim">{dayDate(w.date)}{m && ", " + m.n + " min"}{w.effort && ", " + FELT[w.effort]}{!w.completed && ", not finished"}{Store.isWaiting(w) && <b className="waits">, waiting to send</b>}</span>
          {Store.exercisesIn(w).map((n) => <Did key={n} w={w} name={n} />)}
          {w.notes && <span className="quote">{w.notes}</span>}
          {watch && <span className="did">Watch: {watch}</span>}</span><span className="chev">{ICONS.right()}</span>
      </a>
    );
  };

  const thisWeek = mondayOf(today), newest = now[0] && mondayOf(now[0].date) > thisWeek ? mondayOf(now[0].date) : thisWeek;
  const oldest = now.length ? mondayOf(now[now.length - 1].date) : thisWeek;
  const total = daysBetween(oldest, newest) / 7 + 1;
  const weeks = Array.from({ length: Math.min(shown, total) }, (_, i) => addDays(newest, -7 * i));
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" href="#/progress" aria-label="Back to Progress">{ICONS.back()}</a><h1>History</h1></header>
      {!now.length && <p className="dim">Finished sessions show up here.</p>}
      {now.length > 0 && weeks.map((mon) => {
        const sun = addDays(mon, 6), mine = now.filter((w) => w.date >= mon && w.date <= sun), done = mine.filter((w) => w.completed);
        const minutes = minutesIn(done);
        return (
          <section key={mon} data-testid={"week-" + mon}>
            <div className="split"><h2>{mon === thisWeek ? "This week" : mon === addDays(thisWeek, -7) ? "Last week" : shortDate(mon) + " to " + shortDate(sun)}</h2>
              <p className="dim">{done.length ? done.length + (done.length === 1 ? " session" : " sessions") + (minutes ? ", " + hoursAndMinutes(minutes) : "") : mine.length ? "None finished" : "No sessions"}</p></div>
            {mine.length > 0 && <div className="days week" aria-hidden="true">{Array.from({ length: 7 }, (_, i) => {
              const d = addDays(mon, i), n = done.some((w) => w.date === d);
              return <span key={d} className={"day" + (n ? " on" : "") + (d === today ? " now" : "") + (d > today ? " later" : "")}>{Number(d.slice(8))}</span>;
            })}</div>}
            <div className="list">{mine.map(row)}</div>
          </section>
        );
      })}
      {weeks.length < total && <button className="btn wide" onClick={() => setShown(shown + WEEKS)}>Show older weeks</button>}
      {Store.isPartial() && now.length > 0 && <p className="dim">Sessions older than 3 months appear once there's signal.</p>}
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
      <header className="top"><a className="iconbtn" aria-label="Back" href="#/history">{ICONS.back()}</a><div className="grow"><h1>{w.title}</h1><p className="dim">{longDate(w.date)}{w.minutes && ", " + w.minutes + " min"}{w.effort && ", " + FELT[w.effort]}</p></div></header>
      <div className="list">{Store.exercisesIn(w).map((n) => <div className="listrow" key={n}><Did w={w} name={n} /></div>)}</div>
      {w.conditioningFormat && <p>Conditioning, format {w.conditioningFormat}</p>}
      {w.notes && <p className="quote">{w.notes}</p>}
      {!w.legacy && <button className="btn danger wide" onClick={() => { if (askToDelete(w)) location.hash = "#/history"; }}>Delete this session</button>}
    </div>
  );
}
