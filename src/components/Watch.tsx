/* What the watch recorded: on a session, on the Today screen, and in full. */
import { useState, useSyncExternalStore } from "react";
import * as Garmin from "../data/garmin";
import * as Store from "../data/store";
import type { GarminActivity } from "../data/tables";
import { ICONS, Sheet, toast, useStore } from "./common";
import { dayDate, relativeDate, todayDate } from "../lib/dates";
import { activityText, distanceText, groupOf, minutesOf, typeName } from "../lib/watch";

/** Redraw when the figures change, and while they're being fetched. */
export function useGarmin() { useStore(); useSyncExternalStore(Garmin.subscribe, Garmin.getTick); }
const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
export const sessionHref = (w: Store.Workout) => "#/session/" + encodeURIComponent(w.sessionKey!);

/** What the watch says about a session, in a line. */
export const watchText = (w: Store.Workout) => Garmin.activitiesFor(w).map((a) => activityText(Garmin.figures(a))).filter(Boolean).join("; ");
export function WatchLines({ w }: { w: Store.Workout }) {
  const [open, setOpen] = useState<string | null>(null);
  return <>{Garmin.activitiesFor(w).map((a) => (
    <button key={a.id} className="listrow" data-testid="watch-line" onClick={() => setOpen(a.id)}><span><b>From your watch</b><span className="dim">{activityText(Garmin.figures(a))}</span></span><span className="chev">{ICONS.right()}</span></button>))}
    {open && <ActivitySheet id={open} onClose={() => setOpen(null)} />}</>;
}

/** Log it as one of the plan's sessions, or as one of its own (null). */
function log(a: GarminActivity, planKey: string | null) {
  try {
    const w = Garmin.logAs(a, planKey);
    toast(w.type === "weights" ? "Logged. Add your sets if you like." : "Logged as " + w.title);
    if (w.type === "weights") location.hash = sessionHref(w);
  } catch (e) { toast((e as Error).message); }
}
/** Something you did today or yesterday that isn't in your history yet. */
export function WatchFound({ today }: { today: string }) {
  const [open, setOpen] = useState<string | null>(null), found = Garmin.unlogged(today).slice(0, 3);
  return <>{found.map((a) => {
    const f = Garmin.figures(a), choices = Garmin.planSessionsFor(a).length + Garmin.couldBe(a).length;
    return (
      <section className="panel" key={a.id} data-testid="watch-found">
        <h2>Your watch recorded {typeName(f.type).toLowerCase()}</h2><p className="dim">{relativeDate(a.date, today).replace(/^./, (c) => c.toUpperCase())}{f.start && " at " + f.start}. {activityText(f)}</p>
        <div className="row"><button className="btn primary" onClick={() => (choices ? setOpen(a.id) : log(a, null))}>Log it</button><button className="btn" onClick={() => Garmin.link(a, null)}>Leave it out</button></div>
      </section>
    );
  })}
    {open && <ActivitySheet id={open} onClose={() => setOpen(null)} />}</>;
}

const ZONES = ["Very easy", "Easy", "Moderate", "Hard", "Flat out"];
/** Everything about one activity, and which session it goes with. */
export function ActivitySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [changing, setChanging] = useState(false), a = Store.row("activities", id), today = todayDate();
  if (!a) return null;
  const f = Garmin.figures(a), w = Garmin.workoutFor(a), others = Garmin.couldBe(a).filter((x) => x !== w), planned = Garmin.planSessionsFor(a).filter((s) => ![w, ...others].some((x) => x?.date === a.date && x.snapshot?.key === s.key));
  const top = [["min", f.seconds && String(minutesOf(f))], ["kcal", f.kcal && n0(f.kcal)], ["avg heart rate", f.hr_avg && String(f.hr_avg)], [groupOf(f.type) === "swim" ? "metres" : "km", f.metres && f.metres >= 100 && groupOf(f.type) !== "weights" && distanceText(f.metres, f.type).replace(/ k?m$/, "")]].filter((x): x is [string, string] => !!x[1]);
  const rows = ([["Highest heart rate", f.hr_max], ["Training load", f.load], ["Aerobic effect", f.aerobic && f.aerobic + " of 5"], ["Anaerobic effect", f.anaerobic && f.anaerobic + " of 5"], ["VO2 max", f.vo2max], ["Climbed", f.elevation_m && n0(f.elevation_m) + " m"], ["Steps", f.steps && n0(f.steps)],
    ["Lengths", f.lengths && f.lengths + (f.pool_m ? " of a " + f.pool_m + " m pool" : "")], ["Body Battery", f.battery_change && (f.battery_change > 0 ? "up " : "down ") + Math.abs(f.battery_change)]] as [string, unknown][]).filter((r) => r[1]);
  const spent = f.zones?.reduce((x, y) => x + y, 0) || 0;
  const choose = (go: () => void, said: string) => { go(); setChanging(false); if (said) toast(said); };
  const remove = () => { if (confirm("Delete this from the app? It stays in Garmin. If it's from the last week, it comes back the next time the app fetches.")) { Store.dropRow("activities", a); toast("Deleted"); onClose(); } };
  return (
    <Sheet title={typeName(f.type)} onClose={onClose}>
      <p className="dim">{dayDate(a.date)}{f.start && " at " + f.start}{f.name && ". Garmin calls it “" + f.name + "”"}</p>
      <dl className="numbers">{top.map(([name, v]) => <div key={name}><dt>{name}</dt><dd>{v}</dd></div>)}</dl>
      {w && !changing ? <div className="outcome"><p>This is your <b>{w.title}</b>, {relativeDate(w.date, today)}.</p>
        <div className="row">{w.sessionKey && <a className="btn" href={sessionHref(w)} onClick={onClose}>Open it</a>}<button className="btn quiet" onClick={() => setChanging(true)}>It's something else</button></div></div>
        : <><p className="label">{a.linkBy === "me" && !w ? "You left this out of your history. Which session was it?" : "Which session was it?"}</p>
          <div className="alts">
            {others.map((x) => <button key={x.id} className="alt" onClick={() => choose(() => Garmin.link(a, x), "Goes with " + x.title)}><span>{x.title}</span><span className="dim">{relativeDate(x.date, today)}</span></button>)}
            {planned.map((s) => <button key={s.key} className="alt" data-testid={"log-as-" + s.key} onClick={() => { onClose(); log(a, s.key); }}><span>Log it as {s.name}</span><span className="dim">in your plan</span></button>)}
            <button className="alt" data-testid="log-as-extra" onClick={() => { onClose(); log(a, null); }}><span>Log it as {typeName(f.type).toLowerCase()}</span><span className="dim">not in your plan</span></button>
            {(w || a.linkBy !== "me") && <button className="alt" onClick={() => choose(() => Garmin.link(a, null), "Left out of your history")}><span>None of these</span><span className="dim">leave it out</span></button>}
          </div></>}
      {f.lifts && <><h3>What the watch counted</h3><div className="list tight">{f.lifts.map((l, i) => <div className="listrow" key={i}><span>{l.name}</span><span className="dim">{[l.sets && l.sets + (l.sets === 1 ? " set" : " sets"), l.reps && l.reps + " reps", l.kg && "up to " + l.kg + " kg"].filter(Boolean).join(", ")}</span></div>)}</div><p className="dim">Watches often miscount these. Your own sets are what the app uses.</p></>}
      {f.zones && spent > 0 && <><h3>Time at each effort, by heart rate</h3><div className="zones">{f.zones.map((s, i) => <div key={i}><span>{ZONES[i]}</span><span className="bar" aria-hidden="true"><i style={{ width: s / spent * 100 + "%" }} /></span><b>{Math.round(s / 60)} min</b></div>)}</div></>}
      {rows.length > 0 && <div className="list tight">{rows.map(([name, v]) => <div className="listrow" key={name}><span>{name}</span><span>{String(v)}</span></div>)}</div>}
      <button className="btn danger wide" onClick={remove}>Delete from the app</button>
    </Sheet>
  );
}

/** When the key is about to run out, or has. */
export function KeyNotice({ today }: { today: string }) {
  const left = Garmin.keyDaysLeft(today), s = Garmin.getStatus(), gone = (left != null && left < 0) || (s.state === "problem" && s.code === "bad_key");
  if (!Garmin.isOn() || (!gone && (left == null || left > 14))) return null;
  return (
    <section className="panel" data-testid="key-notice"><h2>{gone ? "Your Garmin key has stopped working" : "Your Garmin key runs out " + (left! < 2 ? "" : "on ") + relativeDate(Store.prefs().garmin.keyEnds!, today)}</h2>
      <p>Make a new one and swap it in Vercel{gone ? "" : " before then"}. Your watch's figures stop updating without it. Everything else carries on.</p><a className="btn wide" href="#/garmin">Show me how</a></section>
  );
}
