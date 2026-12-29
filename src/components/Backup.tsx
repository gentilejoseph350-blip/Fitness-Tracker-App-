/* Export everything as one file, and bring a file back in. */
import { useEffect, useRef, useState } from "react";
import * as Store from "../data/store";
import { buildExport, deliverFile, openImport, packExport, runImport, tally, type ExportFile, type Pictures } from "../data/exportImport";
import { Sheet, toast } from "./common";
import { friendlyError, isNoConnection } from "../lib/supabase";

const size = (bytes: number) => (bytes < 1e6 ? Math.max(1, Math.round(bytes / 1000)) + " KB" : (bytes / 1e6).toFixed(1) + " MB");

export function ExportButton({ quiet }: { quiet?: boolean }) {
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
    <button className={"btn wide" + (ready || quiet ? "" : " primary")} data-testid="export" onClick={prepare} disabled={!!busy}>{busy || "Export my data"}</button>
    {ready && <div className="outcome" data-testid="export-ready"><p>Ready: {tally(ready.data.counts)}. {size(ready.file.size)}.</p>
      {ready.lost > 0 && <p><b>{ready.lost === 1 ? "1 photo" : ready.lost + " photos"} couldn't be fetched, so {ready.lost === 1 ? "it isn't" : "they aren't"} in the file.</b> Everything else is. Tap Export my data to try again.</p>}
      <button className="btn primary" data-testid="export-save" onClick={save}>Save file</button></div>}
  </>;
}
/** Bringing an export back in: what's in it first, and nothing happens until you say so. */
function useImport() {
  const [got, setGot] = useState<{ data: ExportFile; pictures: Pictures; name: string } | null>(null), [msg, setMsg] = useState<string | null>(null);
  const open = async (f: File | undefined) => {
    if (!f) return;
    setGot(null); setMsg("Reading it…");
    try { setGot({ ...(await openImport(f)), name: f.name }); setMsg(null); } catch (err) { setMsg((err as Error).message); }
  };
  const go = ({ data, pictures, name }: NonNullable<typeof got>) => {
    setGot(null); setMsg("Importing…");
    Store.queue.save("import:" + Date.now(), "Import from " + name, async () => {
      try {
        const n = await runImport(data, pictures, setMsg);
        setMsg("Imported " + tally(n.counts) + "." + (n.noPicture ? " " + (n.noPicture === 1 ? "1 photo was" : n.noPicture + " photos were") + " left out, because the picture isn't in this file." : ""));
        // Reload once this save has finished, so its confirmation isn't lost.
        setTimeout(() => void Store.refresh(), 0);
        toast("Import confirmed by the database");
      } catch (err) { setMsg("Import failed: " + friendlyError(err) + " Tap Retry at the top.");
        // An import isn't kept on the phone like an entry is, so it must not say "waiting".
        throw isNoConnection(err) ? new Error("The import didn't finish. Keep the app open and retry when you have signal.") : err; }
    });
  };
  return { open, view: <>
    {got && <div className="outcome" data-testid="import-found"><p><b>Found {tally(Object.fromEntries(Object.entries(got.data.tables).map(([k, v]) => [k, v.length])))}</b>{Date.parse(got.data.exportedAt) > 0 && ", exported on " + new Date(got.data.exportedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.</p>
      <p>Where the app already has the same entry, the file's version takes its place. Nothing is deleted.</p>
      <div className="row"><button className="btn primary" data-testid="import-go" onClick={() => go(got)}>Bring it in</button><button className="btn" onClick={() => { setGot(null); setMsg("Nothing was changed."); }}>No</button></div></div>}
    {msg && <p className="outcome" role="status" data-testid="import-msg">{msg}</p>}
  </> };
}
/** The same for a file picked somewhere else, such as in the coach's chat. */
export function ImportSheet({ file, onClose }: { file: File; onClose: () => void }) {
  const { open, view } = useImport();
  useEffect(() => { void open(file); }, [file]);
  return <Sheet title="An export from this app" onClose={onClose}>{view}</Sheet>;
}
export function Backup() {
  const { open, view } = useImport(), fileRef = useRef<HTMLInputElement>(null);

  return (
    <section className="panel"><h2>Backup</h2>
      <p className="dim">Export saves everything as one file, photos too. Do it now and then, because the free database has no backups you can restore.{Store.prefs().lastExportAt && " Last export: " + new Date(Store.prefs().lastExportAt!).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) + "."}</p>
      <ExportButton />
      <button className="btn wide" onClick={() => fileRef.current?.click()}>Import a file</button>
      {view}
      <input ref={fileRef} type="file" accept="application/json,.json,application/zip,.zip" hidden data-testid="import-file" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
    </section>
  );
}
