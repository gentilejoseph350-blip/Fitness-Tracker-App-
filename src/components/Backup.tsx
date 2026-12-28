/* Export everything as one file, and bring a file back in. */
import { useRef, useState } from "react";
import * as Store from "../data/store";
import { buildExport, deliverFile, openImport, packExport, runImport, tally, type ExportFile, type Pictures } from "../data/exportImport";
import { toast } from "./common";
import { friendlyError, isNoConnection } from "../lib/supabase";

const size = (bytes: number) => (bytes < 1e6 ? Math.max(1, Math.round(bytes / 1000)) + " KB" : (bytes / 1e6).toFixed(1) + " MB");

export function ExportButton() {
  const [busy, setBusy] = useState(""), [ready, setReady] = useState<{ file: File; data: ExportFile; lost: number } | null>(null);
  const prepare = async () => {
    setBusy("Reading…"); setReady(null);
    try { const data = await buildExport(); setReady({ data, ...(await packExport(data, setBusy)) }); }
    catch (e) { toast("Export failed: " + friendlyError(e)); }
    finally { setBusy(""); }
  };
  const save = async () => {
    if (!ready) return;
    const how = await deliverFile(ready.file);
    if (how === "cancelled") return;
    toast(how === "shared" ? "Export shared" : "Export downloaded");
    Store.setPrefs({ lastExportAt: ready.data.exportedAt, exportLaterUntil: null });
  };
  return <>
    {Store.queue.unsavedCount() > 0 && <p className="outcome">Entries that haven't been sent yet won't be in the file. Wait until the top of the screen says Saved.</p>}
    <button className={"btn wide" + (ready ? "" : " primary")} data-testid="export" onClick={prepare} disabled={!!busy}>{busy || "Export my data"}</button>
    {ready && <div className="outcome" data-testid="export-ready"><p>Ready: {tally(ready.data.counts)}. {size(ready.file.size)}.</p>
      {ready.lost > 0 && <p><b>{ready.lost === 1 ? "1 photo" : ready.lost + " photos"} couldn't be fetched, so {ready.lost === 1 ? "it isn't" : "they aren't"} in the file.</b> Everything else is. Tap Export my data to try again.</p>}
      <button className="btn primary" data-testid="export-save" onClick={save}>Save file</button></div>}
  </>;
}
export function Backup() {
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const onImport = async (f: File | undefined) => {
    if (!f) return;
    let data: ExportFile, pictures: Pictures;
    try { ({ data, pictures } = await openImport(f)); } catch (err) { setImportMsg((err as Error).message); return; }
    if (!confirm("Import " + tally(Object.fromEntries(Object.entries(data.tables).map(([k, v]) => [k, v.length]))) + "? Matching entries are overwritten with the file's version. Nothing is deleted.")) return;
    setImportMsg("Importing…");
    Store.queue.save("import:" + Date.now(), "Import from " + f.name, async () => {
      try {
        const n = await runImport(data, pictures, setImportMsg);
        setImportMsg("Imported " + tally(n.counts) + "." + (n.noPicture ? " " + (n.noPicture === 1 ? "1 photo was" : n.noPicture + " photos were") + " left out, because the picture isn't in this file." : ""));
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
      <p className="dim">Export saves everything as one file, photos too. Do it now and then, because the free database has no backups you can restore.{Store.prefs().lastExportAt && " Last export: " + new Date(Store.prefs().lastExportAt!).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) + "."}</p>
      <ExportButton />
      <button className="btn wide" onClick={() => fileRef.current?.click()}>Import a file</button>
      {importMsg && <p className="outcome" role="status" data-testid="import-msg">{importMsg}</p>}
      <input ref={fileRef} type="file" accept="application/json,.json,application/zip,.zip" hidden data-testid="import-file" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ""; }} />
    </section>
  );
}
