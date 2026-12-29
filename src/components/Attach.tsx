/* Attach.tsx — adding photos, screenshots, PDFs and exports to something you're writing. An export
   the app knows opens in the screen it belongs to, which shows what's in it before anything is
   saved. Everything else waits by the box until you send it. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ACCEPT, fits, isKnown, openFile, type Known, type Paper } from "../lib/files";
import { ImportSheet } from "./Backup";
import { CheckInSheet } from "./CheckInSheet";
import { ICONS, Sheet } from "./common";
import { MfpSheet } from "./MfpSheet";
import { PlanLoader } from "./PlanLoader";

function KnownFile({ known: { kind, file }, onClose }: { known: Known; onClose: () => void }) {
  if (kind === "diary") return <MfpSheet file={file} onClose={onClose} />;
  if (kind === "scans") return <CheckInSheet kind="body_scan" file={file} onClose={onClose} />;
  if (kind === "export") return <ImportSheet file={file} onClose={onClose} />;
  return <Sheet title="A training plan" onClose={onClose}><p>That's a plan file made for this app.</p><PlanLoader file={file} onDone={onClose} /></Sheet>;
}

export interface Attach { files: Paper[]; busy: boolean; says: string | null; add: (list: Iterable<File>) => Promise<void>; clear: () => void; button: ReactNode; row: ReactNode; rest: ReactNode }
/** The button, the row of what's attached, and everything else it needs (`rest`), to place where they fit. */
export function useAttach(most = 4): Attach {
  const [files, setFiles] = useState<Paper[]>([]), [busy, setBusy] = useState(false), [says, setSays] = useState<string | null>(null), [known, setKnown] = useState<Known | null>(null);
  const input = useRef<HTMLInputElement>(null), now = useRef(files), here = useRef(true);
  now.current = files;
  useEffect(() => () => { here.current = false; }, []);
  const add = async (list: Iterable<File>) => {
    const picked = [...list], got: Paper[] = [];
    if (!picked.length) return;
    let bad = now.current.length + picked.length > most ? "You can send " + most + " at a time, so the rest were left out." : "";
    setSays(null); setBusy(true);
    for (const f of picked.slice(0, Math.max(0, most - now.current.length))) try {
      const x = await openFile(f);
      if (isKnown(x)) setKnown(x);
      else if (fits([...now.current, ...got, x])) got.push(x);
      else { if (x.url) URL.revokeObjectURL(x.url); bad ||= "That's too much to send in one go, so " + (x.kind === "photo" ? "a photo was" : x.name + " was") + " left out. Send it in its own message."; }
    } catch (e) { bad ||= (e as Error).message; }
    if (!here.current) return;
    setFiles([...now.current, ...got].slice(0, most)); setSays(bad || null); setBusy(false);
  };
  const drop = (f: Paper) => { if (f.url) URL.revokeObjectURL(f.url); setFiles(files.filter((x) => x !== f)); setSays(null); };
  return {
    files, busy, says, add, clear: () => { setFiles([]); setSays(null); },
    button: <button type="button" className="attachbtn" aria-label="Add a photo or file" disabled={busy} data-testid="attach" onClick={() => input.current?.click()}>{ICONS.attach()}</button>,
    row: (files.length > 0 || busy) && <div className="papers">{files.map((f) => (
      <span className="paper" key={f.id} data-testid="attached">{f.url ? <img src={f.url} alt="Your photo" /> : <span>{f.name}</span>}<button type="button" aria-label={"Take out " + (f.kind === "photo" ? "this photo" : f.name)} onClick={() => drop(f)}>{ICONS.close()}</button></span>
    ))}{busy && <span className="dim">Opening…</span>}</div>,
    rest: <><input ref={input} type="file" accept={ACCEPT} multiple hidden data-testid="attach-file" onChange={(e) => { const list = [...(e.target.files || [])]; e.target.value = ""; void add(list); }} />{known && <KnownFile known={known} onClose={() => setKnown(null)} />}</>,
  };
}
