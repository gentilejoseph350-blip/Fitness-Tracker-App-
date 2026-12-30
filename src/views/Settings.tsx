import { useEffect, useState, useSyncExternalStore } from "react";
import * as Store from "../data/store";
import * as Api from "../data/coachApi";
import * as Garmin from "../data/garmin";
import { Backup } from "../components/Backup";
import { Choice, ICONS, toast, useStore } from "../components/common";
import { HomeSheet } from "../components/HomeSheet";
import { MfpSheet } from "../components/MfpSheet";
import { FileBox } from "../components/FileBox";
import { NewPlanSheet } from "../components/PlanSheets";
import { PlanUpload } from "../components/PlanUpload";
import { HERE } from "../data/phone";
import { relativeDate, todayDate } from "../lib/dates";
import { clockText } from "../lib/rest";
import { buildContext } from "../coach/context";
import { canSpeak } from "../coach/voice";
import { APP_VERSION, BUILD_TIME, checkForUpdate } from "../pwa";

const time = (t: number | null) => (t ? new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : null);

export function SettingsView() {
  useStore();
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" href="#/insights" aria-label="Back to Insights">{ICONS.back()}</a><div className="grow"><h1>Settings</h1></div></header>
      <Widgets />
      <RestSettings />
      {!Store.needsUpdate() && <AboutYou />}
      <Backup />
      {!Store.needsUpdate() && <YourPlan />}
      {!Store.needsStage2() && <FoodSettings />}
      {!Store.needsStage2() && <Watch />}
      <Coach />
      <Account />
      <About />
    </div>
  );
}

function Widgets() {
  const [open, setOpen] = useState(false);
  return (
    <section className="panel"><h2>Insights</h2><p className="dim">Choose which widgets it shows, and in what order. On the screen itself you can press and hold one to move it.</p>
      <button className="btn wide" data-testid="arrange" onClick={() => setOpen(true)}>Choose your widgets</button>
      {open && <HomeSheet onClose={() => setOpen(false)} />}
    </section>
  );
}
function YourPlan() {
  const [picking, setPicking] = useState(false), plan = Store.currentPlan()?.plan;
  return (
    <section className="panel"><h2>Training plan</h2><p>{plan ? "Using " + plan.name + "." : "No plan loaded yet."}</p>
      {plan && <a className="btn wide" href="#/changes" data-testid="to-changes">Changes you've made</a>}
      {plan ? <button className="btn wide" onClick={() => setPicking(true)}>Start a new plan</button> : <PlanUpload />}
      <a className="btn wide" href="#/fresh" data-testid="start-fresh">Start fresh</a>
      {picking && <NewPlanSheet onClose={() => setPicking(false)} />}
    </section>
  );
}
function FoodSettings() {
  const [mfp, setMfp] = useState(false);
  return (
    <section className="panel"><h2>Food</h2>
      <p className="dim">Bring in what you've logged in MyFitnessPal from its export file.</p>
      <button className="btn wide" onClick={() => setMfp(true)}>Import from MyFitnessPal</button>
      {mfp && <MfpSheet onClose={() => setMfp(false)} />}
    </section>
  );
}

function Watch() {
  const last = Garmin.lastSync();
  return (
    <section className="panel"><h2>Garmin</h2>
      <p>{last ? "Connected. Last fetched " + relativeDate(last.day, todayDate()) + "." : "Bring in activities, sleep, heart rate, steps and calories burned from your watch."}</p>
      <a className="btn wide" href="#/garmin" data-testid="to-garmin">{last ? "Open Garmin" : "Connect your watch"}</a>
    </section>
  );
}

const LENGTHS = [45, 60, 90, 120, 150, 180, 240, 300];
function RestSettings() {
  const rest = Store.prefs().rest, set = (p: Partial<Store.Prefs["rest"]>) => Store.setPrefs({ rest: { ...rest, ...p } });
  const pick = (key: "main" | "other", name: string, about: string) => (
    <label className="inline" key={key}><span>{name}<span className="dim">{about}</span></span>
      <select className="field" value={rest[key]} data-testid={"rest-" + key} onChange={(e) => set({ [key]: Number(e.target.value) })}>
        {Array.from(new Set([...LENGTHS, rest[key]])).sort((a, b) => a - b).map((n) => <option key={n} value={n}>{clockText(n)}</option>)}</select></label>
  );
  return (
    <section className="panel" data-testid="rest-settings"><h2>Rest timer</h2>
      {Store.needsStage1() ? <p className="dim">On. You can change it once you've run the database update on Insights.</p> : <>
        <Choice label="Rest timer" value={rest.on ? "on" : "off"} options={[{ v: "on", text: "On" }, { v: "off", text: "Off" }]} onChange={(v) => set({ on: v === "on" })} />
        {rest.on && <>{pick("main", "Main lifts", "weights for 10 reps or fewer")}{pick("other", "Everything else", "")}
          <Choice label="Sound at the end" value={rest.sound ? "on" : "off"} options={[{ v: "on", text: "Beep at the end" }, { v: "off", text: "Silent" }]} onChange={(v) => set({ sound: v === "on" })} />
          <p className="dim">It starts when you tick a set. It can only beep while the app is open on screen.</p></>}
      </>}
    </section>
  );
}

function AboutYou() {
  const [text, setText] = useState(Store.coachNotes());
  const st = Store.queue.keyState("coach-notes");
  return (
    <section className="panel"><h2>About you</h2>
      <label className="dim" htmlFor="about">Injuries, kit, likes and dislikes. The coach reads this.</label>
      <FileBox what="what their coach should know: injuries, health, job, kit, and food they like or can't have" id="about" failed={st?.state === "failed"} rows={4} value={text} testId="about-you" onChange={(t) => { setText(t); Store.setCoachNotes(t, 900); }} />
    </section>
  );
}

function Coach() {
  useSyncExternalStore(Api.subscribe, Api.getTick);
  useEffect(() => { if (!Store.needsUpdate()) void Api.checkStatus(); }, []);
  const s = Api.getStatus();
  const copy = async () => {
    const text = "Here's my FAT2FIT training data.\n\n" + buildContext(false);
    try { await navigator.clipboard.writeText(text); toast("Copied. Paste it into Claude."); }
    catch { window.prompt("Copy this text:", text); }
  };
  return (
    <section className="panel"><h2>Coach</h2>
      <p>{Store.needsUpdate() ? "Waiting for the database update." : s.state === "ready" ? "On. $" + s.spent.toFixed(3) + " used of today's $" + s.limit.toFixed(2) + " limit." : s.state === "off" ? "Not set up yet. The rest of the app works without it." : s.state === "problem" ? s.message : "Checking…"}</p>
      {canSpeak && !Store.needsStage1() && <><p className="label">Read replies out loud</p><Choice label="Read replies out loud" value={Store.prefs().speak ? "on" : "off"} options={[{ v: "on", text: "On" }, { v: "off", text: "Off" }]} onChange={(v) => Store.setPrefs({ speak: v === "on" })} /></>}
      <button className="btn wide" onClick={copy}>Copy progress for Claude</button>
    </section>
  );
}

/** Signing out wipes this app's data from the phone, so warn if any of it exists nowhere else. */
export async function signOutAfterAsking(): Promise<void> {
  const n = await Store.unsentCount();
  if (n > 0 && !confirm((n === 1 ? "1 entry hasn't" : n + " entries haven't") + " been sent yet. Signing out deletes " + (n === 1 ? "it" : "them") + " for good. Sign out anyway?")) return;
  await Store.signOut();
}

function Account() {
  const unsaved = Store.queue.unsavedCount(), last = time(Store.queue.lastConfirmedAt);
  return (
    <section className="panel"><h2>Account</h2>
      <p>Signed in as <span data-testid="account-email">{Store.getEmail()}</span>.</p>
      <p className="dim">Loaded from the database at {time(Store.getLoadedAt())}. {last ? "Last save confirmed at " + last + "." : "Nothing saved yet this visit."} {unsaved ? unsaved + " not sent yet." : ""}</p>
      <p className="dim">For when there's no signal, {HERE} keeps a copy of your plan and the last 3 months, and anything not sent yet. Signing out removes it.</p>
      <button className="btn wide" data-testid="sign-out" onClick={() => void signOutAfterAsking()}>Sign out</button>
    </section>
  );
}

function About() {
  const [msg, setMsg] = useState<string | null>(null);
  const check = async () => {
    setMsg("Checking…");
    const r = await checkForUpdate();
    setMsg(r === "updating" ? "New version found. It loads as soon as everything is saved." : r === "latest" ? "You're on the latest version." : r === "offline" ? "Couldn't check. You seem to be offline." : "Updates aren't available in this browser.");
  };
  return (
    <section className="panel"><h2>This app</h2>
      <p className="dim">Version <span data-testid="app-version">{APP_VERSION}</span>, built {new Date(BUILD_TIME).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}. It should match the latest deployment in Vercel.</p>
      <p className="dim">Food data: UK food table (CoFID 2021), which contains public sector information licensed under the Open Government Licence v3.0, and Open Food Facts, under the Open Database Licence.</p>
      <button className="btn wide" onClick={check}>Check for update</button>
      {msg && <p className="outcome" role="status">{msg}</p>}
    </section>
  );
}
