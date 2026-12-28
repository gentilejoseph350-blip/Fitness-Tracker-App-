import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as Store from "../data/store";
import * as Api from "../data/coachApi";
import { buildExport, deliverFile, exportFileName, parseImport, runImport, type ExportFile } from "../data/exportImport";
import { Choice, ICONS, toast, useStore } from "../components/common";
import { PlanLoader } from "../components/PlanLoader";
import { friendlyError, isNoConnection } from "../lib/supabase";
import { HERE } from "../data/phone";
import { clockText } from "../lib/rest";
import { buildContext } from "../coach/context";
import { APP_VERSION, BUILD_TIME, checkForUpdate } from "../pwa";

const time = (t: number | null) => (t ? new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : null);

export function SettingsView() {
  useStore();
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" href="#/today" aria-label="Back to Today">{ICONS.back()}</a><div className="grow"><h1>Settings</h1></div></header>
      <RestSettings />
      {!Store.needsUpdate() && <AboutYou />}
      <Backup />
      {!Store.needsUpdate() && <section className="panel"><h2>Training plan</h2><p>{Store.basePlan() ? "Using " + Store.basePlan()!.name + "." : "No plan loaded yet."}</p><PlanLoader /></section>}
      <Coach />
      <Account />
      <About />
    </div>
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
      {Store.needsStage1() ? <p className="dim">On. You can change it once you've run the database update on the Today screen.</p> : <>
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
      <textarea id="about" className={"field" + (st?.state === "failed" ? " fail" : "")} rows={4} value={text} data-testid="about-you" onChange={(e) => { setText(e.target.value); Store.setCoachNotes(e.target.value, 900); }} />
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

function Backup() {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<{ json: string; file: ExportFile } | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const prepare = async () => {
    setBusy(true); setReady(null);
    try { const file = await buildExport(); setReady({ json: JSON.stringify(file, null, 2), file }); }
    catch (e) { toast("Export failed: " + friendlyError(e)); }
    finally { setBusy(false); }
  };
  const save = async () => {
    if (!ready) return;
    const how = await deliverFile(ready.json, exportFileName());
    if (how === "cancelled") return;
    toast(how === "shared" ? "Export shared" : "Export downloaded");
    Store.setPrefs({ lastExportAt: ready.file.exportedAt, exportLaterUntil: null });
  };
  const onImport = async (f: File | undefined) => {
    if (!f) return;
    let parsed: ExportFile;
    try { parsed = parseImport(await f.text()); } catch (err) { setImportMsg((err as Error).message); return; }
    const t = parsed.tables;
    if (!confirm("Import " + t.workouts.length + " sessions, " + t.sets.length + " sets, " + t.bodyweight.length + " weigh-ins and " + t.check_ins.length + " check-in results? Matching entries are overwritten with the file's version. Nothing is deleted.")) return;
    setImportMsg("Importing…");
    Store.queue.save("import:" + Date.now(), "Import from " + f.name, async () => {
      try {
        const n = await runImport(parsed);
        setImportMsg("Imported " + n.workouts + " sessions, " + n.sets + " sets and " + n.bodyweight + " weigh-ins.");
        // Reload once this save has finished, so its confirmation isn't lost.
        setTimeout(() => void Store.refresh(), 0);
        toast("Import confirmed by the database");
      } catch (err) { setImportMsg("Import failed: " + friendlyError(err) + " Tap Retry at the top.");
        // An import isn't kept on the phone like an entry is, so it must not say "waiting".
        throw isNoConnection(err) ? new Error("The import didn't finish. Keep the app open and retry when you have signal.") : err; }
    });
  };

  return (
    <section className="panel"><h2>Backup</h2>
      <p className="dim">Export saves everything as one file. Do it now and then, because the free database has no backups you can restore.{Store.prefs().lastExportAt && " Last export: " + new Date(Store.prefs().lastExportAt!).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) + "."}</p>
      {Store.queue.unsavedCount() > 0 && <p className="outcome">Entries that haven't been sent yet won't be in the file. Wait until the top of the screen says Saved.</p>}
      <div className="row">
        <button className={"btn" + (ready ? "" : " primary")} data-testid="export" onClick={prepare} disabled={busy}>{busy ? "Reading…" : "Export my data"}</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Import a file</button>
      </div>
      {ready && <div className="outcome" data-testid="export-ready"><p>Ready: {ready.file.counts.workouts} sessions, {ready.file.counts.sets} sets, {ready.file.counts.bodyweight} weigh-ins{ready.file.counts.check_ins ? ", " + ready.file.counts.check_ins + " check-in results" : ""}{ready.file.counts.plan_changes ? ", " + ready.file.counts.plan_changes + " plan changes" : ""}.</p><button className="btn primary" data-testid="export-save" onClick={save}>Save file</button></div>}
      {importMsg && <p className="outcome" role="status" data-testid="import-msg">{importMsg}</p>}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden data-testid="import-file" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ""; }} />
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
      <button className="btn wide" onClick={check}>Check for update</button>
      {msg && <p className="outcome" role="status">{msg}</p>}
    </section>
  );
}
