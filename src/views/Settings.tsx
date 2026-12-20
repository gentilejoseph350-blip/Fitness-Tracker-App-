import { useRef, useState } from "react";
import * as Store from "../data/store";
import { buildExport, deliverFile, exportFileName, parseImport, runImport, type ExportFile } from "../data/exportImport";
import { toast, useStore } from "../components/common";
import { supabase, friendlyError } from "../lib/supabase";
import { LIFT_ORDER, TOTAL_WEEKS, type LiftKey } from "../lib/programme";
import { LIFT_NAME, fmtKg } from "../lib/calc";
import { APP_VERSION, BUILD_TIME, checkForUpdate } from "../pwa";

export function SettingsView() {
  useStore();
  const orm = Store.currentOneRepMaxes();
  const [drafts, setDrafts] = useState<Record<LiftKey, string>>(() => {
    const d = {} as Record<LiftKey, string>;
    LIFT_ORDER.forEach((k) => { d[k] = fmtKg(orm[k]); });
    return d;
  });
  const round = Store.getSettings().roundingKg;
  const history = Store.oneRepMaxHistory().slice().reverse().slice(0, 8);

  const saveOrms = () => {
    LIFT_ORDER.forEach((k) => {
      const v = Number((drafts[k] || "").replace(",", "."));
      if (isFinite(v) && v > 0) Store.saveOneRepMax(k, v, "manual");
    });
    toast("Saving 1RMs…");
  };

  return (
    <div className="view view-settings">
      <header className="page-head"><h1>Settings</h1></header>
      <AccountBlock />

      <div className="setting-block card">
        <div className="sb-title">Your 1RMs</div>
        {!Store.hasRealOneRepMaxes() && <div className="hint warn">These are starting placeholders — set your real tested 1RMs. Phase 1 of the old plan uses fixed kg so it works either way; Phase 2–3 calculate from these.</div>}
        {LIFT_ORDER.map((key) => (
          <div className="orm-row" key={key}>
            <label className="orm-name">{key === "pullup" ? <>Pull-up <span className="muted">(added load)</span></> : LIFT_NAME[key]}</label>
            <div className="orm-input">
              <input className="num-input" type="text" inputMode="decimal" value={drafts[key]}
                onChange={(e) => setDrafts({ ...drafts, [key]: e.target.value })} /><span className="kg">kg</span>
            </div>
          </div>
        ))}
        <button className="save-orms" onClick={saveOrms}>Save 1RMs</button>
        <p className="hint">Edit the numbers, then tap Save. They drive every percentage-based weight.</p>
      </div>

      <div className="setting-block card">
        <div className="sb-title">Rounding <span className="muted">— auto-calculated weights snap to</span></div>
        <div className="roundopts">
          {[2.5, 1.25, 5].map((v) => (
            <button key={v} className={"roundopt" + (round === v ? " active" : "")} onClick={() => Store.setRounding(v)}>{v} kg</button>
          ))}
        </div>
      </div>

      <div className="setting-block card">
        <div className="sb-title">Jump to week</div>
        <div className="orm-input">
          <input className="num-input" type="text" inputMode="numeric" defaultValue={Store.getSettings().currentWeek}
            onChange={(e) => { const n = parseInt(e.target.value, 10); if (!isNaN(n)) Store.setCurrentWeek(n); }} />
          <span className="kg">/ {TOTAL_WEEKS}</span>
        </div>
      </div>

      {history.length > 0 && (
        <div className="setting-block card">
          <div className="sb-title">Recent 1RM updates</div>
          {history.map((h) => (
            <div className="hist-1rm" key={h.id}><span>{LIFT_NAME[h.lift]}</span><span className="mono">{fmtKg(h.kg)} kg</span><span className="muted">{h.recordedAt.slice(0, 10)}</span></div>
          ))}
        </div>
      )}

      <BackupBlock />
      <AboutBlock />
    </div>
  );
}

function AccountBlock() {
  const unsaved = Store.queue.unsavedCount();
  const installed = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;
  const loadedAt = Store.getLoadedAt();
  const last = Store.queue.lastConfirmedAt;
  const signOut = async () => {
    if (unsaved > 0 && !confirm(unsaved + " change(s) are not saved yet. Signing out will lose them. Sign out anyway?")) return;
    await supabase.auth.signOut();
  };
  return (
    <div className="setting-block card">
      <div className="sb-title">Account &amp; data</div>
      <div className="stat-row"><span className="stat-k">Signed in as</span><span className="stat-v" data-testid="account-email">{Store.getEmail()}</span></div>
      <div className="stat-row"><span className="stat-k">Data loaded from database</span><span className="stat-v ok">{loadedAt ? new Date(loadedAt).toLocaleTimeString() : "—"}</span></div>
      <div className="stat-row"><span className="stat-k">Last confirmed save</span><span className="stat-v ok">{last ? new Date(last).toLocaleTimeString() : "none this visit"}</span></div>
      <div className="stat-row"><span className="stat-k">Unsaved changes</span><span className={"stat-v " + (unsaved ? "warn" : "ok")}>{unsaved}</span></div>
      <div className="stat-row"><span className="stat-k">Installed to home screen</span><span className={"stat-v " + (installed ? "ok" : "warn")}>{installed ? "yes" : "no"}</span></div>
      <p className="hint">Your data lives in your Supabase database, not on this phone. Nothing is kept on the device except your login.</p>
      <div className="btn-row" style={{ marginTop: 12 }}><button className="btn" onClick={signOut}>Sign out</button></div>
    </div>
  );
}

function BackupBlock() {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<{ json: string; file: ExportFile } | null>(null);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const prepare = async () => {
    setBusy(true); setReady(null);
    try {
      const file = await buildExport();
      setReady({ json: JSON.stringify(file, null, 2), file });
    } catch (e) {
      toast("Export failed: " + friendlyError(e));
    } finally { setBusy(false); }
  };
  const save = async () => {
    if (!ready) return;
    const how = await deliverFile(ready.json, exportFileName());
    if (how !== "cancelled") toast(how === "shared" ? "Export shared" : "Export downloaded");
  };
  const copy = async () => {
    if (!ready) return;
    try { await navigator.clipboard.writeText(ready.json); toast("Export copied"); }
    catch { toast("Couldn't copy — use Save file instead"); }
  };
  const copySummary = async () => {
    try { await navigator.clipboard.writeText(Store.exportSummary()); toast("Progress copied — paste into Claude"); }
    catch { window.prompt("Copy this text:", Store.exportSummary()); }
  };
  const onImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      let parsed: ExportFile;
      try { parsed = parseImport(String(reader.result)); }
      catch (err) { setImportMsg((err as Error).message); return; }
      if (!confirm("Import " + (parsed.tables.workouts.length) + " workouts, " + parsed.tables.sets.length + " sets, " +
        parsed.tables.bodyweight.length + " bodyweight entries and " + parsed.tables.one_rep_maxes.length +
        " 1RMs into your database? Matching rows are overwritten; nothing is deleted.")) return;
      setImportMsg("Importing…");
      Store.queue.save("import:" + Date.now(), "Import from " + f.name, async () => {
        try {
          const n = await runImport(parsed);
          setImportMsg("Imported " + n.workouts + " workouts, " + n.sets + " sets, " + n.bodyweight + " bodyweight, " + n.one_rep_maxes + " 1RMs. Reloading…");
          await Store.load({ id: Store.getUserId(), email: Store.getEmail() });
          toast("Import confirmed by the database");
        } catch (err) {
          setImportMsg("Import failed: " + friendlyError(err) + " — tap Retry at the top.");
          throw err;
        }
      });
    };
    reader.readAsText(f);
  };

  return (
    <div className="setting-block card">
      <div className="sb-title">Backup &amp; share</div>
      <div className="btn-row"><button className="btn accent-btn" onClick={copySummary}>Copy progress for Claude</button></div>
      <div className="btn-row">
        <button className="btn" data-testid="export" onClick={prepare} disabled={busy}>{busy ? "Reading database…" : "Export all my data"}</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Import from file</button>
      </div>
      {ready && (
        <div className="export-ready" data-testid="export-ready">
          <div className="hint">Export ready, read from the database just now: {ready.file.counts.workouts} workouts · {ready.file.counts.sets} sets ·{" "}
            {ready.file.counts.bodyweight} bodyweight · {ready.file.counts.one_rep_maxes} 1RMs.</div>
          <div className="btn-row" style={{ marginTop: 10 }}>
            <button className="btn accent-btn" data-testid="export-save" onClick={save}>Save file</button>
            <button className="btn" onClick={copy}>Copy JSON</button>
          </div>
        </div>
      )}
      {importMsg && <div className="hint" data-testid="import-msg">{importMsg}</div>}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onImport} />
      <p className="hint">Export downloads everything in your database as one JSON file — keep a copy somewhere safe now and then (the free database plan has no restorable backups). Import restores a file made by Export.</p>
    </div>
  );
}

function AboutBlock() {
  const [msg, setMsg] = useState<string | null>(null);
  const check = async () => {
    setMsg("Checking…");
    const r = await checkForUpdate();
    setMsg(r === "updating" ? "New version found — it will load as soon as everything is saved." :
      r === "latest" ? "You're on the latest version." :
      r === "offline" ? "Couldn't check — you seem to be offline." : "Updates aren't available in this browser.");
  };
  return (
    <div className="setting-block card">
      <div className="sb-title">About</div>
      <div className="stat-row"><span className="stat-k">Version</span><span className="stat-v" data-testid="app-version">{APP_VERSION}</span></div>
      <div className="stat-row"><span className="stat-k">Built</span><span className="stat-v">{new Date(BUILD_TIME).toLocaleString()}</span></div>
      <div className="btn-row" style={{ marginTop: 12 }}><button className="btn" onClick={check}>Check for update</button></div>
      {msg && <p className="hint">{msg}</p>}
      <p className="hint">The version is the code's commit id. Compare it with the latest deployment in Vercel (Deployments tab) to confirm your phone has the newest build.</p>
    </div>
  );
}
