/* Garmin: setting it up, fetching, and everything the watch has recorded. */
import { useEffect, useState } from "react";
import * as Garmin from "../data/garmin";
import * as Store from "../data/store";
import { goBack, ICONS } from "../components/common";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { ActivitySheet, useGarmin } from "../components/Watch";
import { dayDate, relativeDate, todayDate } from "../lib/dates";
import { activityText, typeName } from "../lib/watch";

const PAGE = 12, KEY_PAGE = "https://connect.garmin.com/app/settings/personalApiToken";
const PARTS: Record<string, string> = { days: "steps, heart rate and calories", sleep: "sleep", hrv: "HRV", vo2: "VO2 max", activities: "activities" };
const clock = (t: number) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function GarminView() {
  useGarmin();
  const [open, setOpen] = useState<string | null>(null), [shown, setShown] = useState(PAGE), [older, setOlder] = useState("");
  useEffect(() => { if (!Store.needsStage2() && !Garmin.isOn() && Garmin.getStatus().state !== "ready") void Garmin.check(); }, []);
  const today = todayDate(), all = Garmin.activities(), first = Garmin.earliest();
  const more = async () => { setOlder(""); if (!(await Garmin.fetchOlder())) setOlder(Garmin.getStatus().state === "problem" ? "" : "Garmin has nothing from before that."); };
  return (
    <div className="view">
      <header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button><h1>Garmin</h1></header>
      {Store.needsStage2() ? <UpdateNeeded /> : <Connection today={today} />}
      {all.length > 0 && <section data-testid="activities"><h2>Activities</h2>
        <div className="list">{all.slice(0, shown).map((a) => {
          const f = Garmin.figures(a), w = Garmin.workoutFor(a);
          return <button key={a.id} className="listrow" onClick={() => setOpen(a.id)}><span><b>{typeName(f.type)}{w && w.title.toLowerCase() !== typeName(f.type).toLowerCase() && ", " + w.title}</b><span className="dim">{relativeDate(a.date, today).replace(/^./, (c) => c.toUpperCase())}{f.start && " at " + f.start}. {activityText(f, true)}{!w && ". Not in your history"}</span></span><span className="chev">{ICONS.right()}</span></button>;
        })}</div>
        {all.length > shown && <button className="btn wide" onClick={() => setShown(shown + PAGE * 2)}>Show more</button>}
      </section>}
      {Garmin.isOn() && first && <section><button className="btn wide" disabled={!!Garmin.working()} onClick={() => void more()}>Get 3 more months</button><p className="dim">{older || "You have figures from " + dayDate(first) + " onwards."}</p></section>}
      {!Store.needsStage2() && <details className="old"><summary>What Garmin doesn't share</summary><p className="dim">Training readiness, training status, recovery time and race predictions aren't in Garmin's official feed, so they can't be shown here. The app can't send workouts to your watch either. Calories burned are the watch's estimate, and can be a few hundred out.</p></details>}
      {open && <ActivitySheet id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Connection({ today }: { today: string }) {
  const s = Garmin.getStatus(), busy = Garmin.working(), last = Garmin.lastSync(), on = Garmin.isOn(), left = Garmin.keyDaysLeft(today), missed = Garmin.lastMissed();
  const problem = s.state === "problem" && <p className="outcome bad" role="alert" data-testid="garmin-problem">{s.message}</p>;
  if (!on) return (
    <section className="panel" data-testid="garmin-setup"><h2>{s.state === "ready" ? "Garmin lets the app in" : "Connect your watch"}</h2>
      <p>{s.state === "ready" ? "Now fetch your last 30 days. After that it keeps itself up to date when you open the app." : "Bring in your activities, sleep, resting heart rate, HRV, steps and calories burned. It uses Garmin's official Personal API, which is free. The app never asks for your Garmin password."}</p>
      {problem}
      {s.state === "off" && <Steps />}
      {s.state === "ready" ? <button className="btn primary big wide" disabled={!!busy} data-testid="garmin-first" onClick={() => void Garmin.sync()}>{busy || "Fetch my last 30 days"}</button>
        : <button className={"btn wide" + (s.state === "off" ? "" : " primary")} disabled={s.state === "checking"} data-testid="garmin-check" onClick={() => void Garmin.check()}>{s.state === "checking" ? "Checking…" : s.state === "problem" ? "Try again" : "Check again"}</button>}
      {s.state === "problem" && s.code === "bad_key" && <details className="old"><summary>How to make a new key</summary><Steps swap /></details>}
      <p className="dim">When you message the coach, it's told your last 7 days of these figures.</p>
    </section>
  );
  return (
    <section className="panel" data-testid="garmin-on"><h2>Connected</h2>
      <p>{busy ? busy + "…" : last && "Last fetched " + relativeDate(last.day, today) + " at " + clock(last.at) + ". It does this by itself when you open the app, every 3 hours at most."}</p>
      {problem}
      {!busy && missed.length > 0 && <p className="outcome" role="status">Garmin didn't send your {missed.map((m) => PARTS[m] || m).join(" or ")} this time. The app tries again next time.</p>}
      <button className="btn wide" disabled={!!busy} data-testid="garmin-sync" onClick={() => void Garmin.sync()}>{busy ? "Fetching…" : "Fetch now"}</button>
      <label className="inline"><span>Your key runs out<span className="dim">{left == null ? "Shown when you make it" : left < 0 ? "It has. Make a new one" : left <= 14 ? "Make a new one before then" : "You'll be reminded 2 weeks before"}</span></span>
        <input type="date" className="field date" value={Store.prefs().garmin.keyEnds || ""} data-testid="key-ends" onChange={(e) => Garmin.setKeyEnds(e.target.value || null)} /></label>
      <details className="old" open={(left != null && left <= 14) || (s.state === "problem" && s.code === "bad_key") || undefined}><summary>How to make a new key</summary><Steps swap /></details>
    </section>
  );
}

function Steps({ swap }: { swap?: boolean }) {
  return (
    <div className="notice"><ol>
      <li>On your laptop, sign in to Garmin Connect and open <a href={KEY_PAGE} target="_blank" rel="noreferrer">its Personal API page</a>.</li>
      <li>Create a key and pick 1 year. Garmin only shows it once, so copy it straight away.</li>
      <li>In Vercel, open this project, then Settings, then Environment Variables. {swap ? "Edit GARMIN_API_KEY and paste the new key over the old one." : "Add one called GARMIN_API_KEY and paste the key as its value."} Don't paste it anywhere else, and that includes chats.</li>
      <li>Still in Vercel, redeploy. Then come back here and tap {swap ? "Fetch now" : "Check again"}.</li>
    </ol></div>
  );
}
