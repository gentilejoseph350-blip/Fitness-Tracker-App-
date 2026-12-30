/* Straight after a session: what you did, and the button to share it. */
import * as Store from "../data/store";
import { aimIn, musclesOf, personalBests, sessionsIn } from "../data/figures";
import { bestHref, posterFor, setWords, shareHref } from "../data/share";
import { ICONS, tie, useStore } from "../components/common";
import { MuscleMap } from "../components/MuscleMap";
import { useGarmin } from "../components/Watch";
import { addDays, dayDate, mondayOf, relativeDate, todayDate } from "../lib/dates";

export function DoneView({ id }: { id: string }) {
  useStore(); useGarmin();
  const w = Store.sessionByKey(id), made = w && posterFor("session", w.key)?.poster;
  if (!w || !made) return <div className="view"><header className="top"><h1>Nothing here yet</h1></header><p>Finish a session and it shows up here.</p><a className="btn wide" href="#/insights">Back to Insights</a></div>;
  const monday = mondayOf(w.date), n = sessionsIn(monday, addDays(monday, 6)).length, aim = aimIn(monday, addDays(monday, 6)), bests = personalBests().filter((b) => b.date === w.date && !b.tested && Store.exercisesIn(w).some((e) => e.toLowerCase() === b.name.toLowerCase()));
  const m = musclesOf([w]), figures = made.figures.length ? made.figures : made.big.map((x) => { const [value, ...label] = x.split(" "); return { value, label: label.join(" ") === "min" ? "minutes" : label.join(" ") }; });
  return (
    <div className="view finished" data-testid="done">
      <header className="top"><div><p className="kicker">{relativeDate(w.date, todayDate()) === "today" ? "Done" : dayDate(w.date)}</p><h1>{w.title}</h1></div></header>
      {figures.length > 0 && <div className="targets">{figures.map((f) => <div key={f.label}><b>{f.value}</b><span>{f.label}</span></div>)}</div>}
      <p className="lead-line">{aim > 0 ? tie(n + " of " + aim + " sessions this week.") : "Session " + n + " this week."}{aim > 0 && n >= aim && " That's your week's target met."}</p>
      {bests.map((b) => <div key={b.name} className="donerow"><a href={bestHref(b)}><span className="tick">PB</span><span>{b.name} {tie(setWords(b.set, b.load))}</span></a><a className="btn small sharebtn" aria-label={"Share your " + b.name + " best"} href={bestHref(b)}>{ICONS.share()}Share</a></div>)}
      <a className="btn primary big wide withicon center" data-testid="done-share" href={shareHref("session", w.key)}>{ICONS.share()}Share this session</a>
      <a className="btn wide withicon center" data-testid="done-photo" href={shareHref("session", w.key, true)}>{ICONS.camera()}Put it on a photo</a>
      {m.total > 0 && <section><h2>What you worked</h2><MuscleMap sets={m.sets} /><p className="dim">An estimate, from the sets you logged.</p></section>}
      <div className="row"><a className="btn grow" data-testid="done-today" href="#/insights">Back to Insights</a><a className="btn quiet" href={"#/session/" + encodeURIComponent(w.sessionKey || w.key)}>Change something</a></div>
    </div>
  );
}
