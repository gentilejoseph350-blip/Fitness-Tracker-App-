/* FileBox.tsx — a big text box you can also fill from a photo, a screenshot, a PDF or a file. It
   shows what it found first, and only puts it in the box if you say so. */
import { useRef, useState } from "react";
import { read } from "../data/coachApi";
import { ACCEPT, isKnown, openFile } from "../lib/files";
import { ICONS } from "./common";
import { TextBox } from "./Mic";

const MOST = 1500;
/** `what` = what the box is for, so only what belongs in it is read out of a long document. */
export function FileBox({ what, ...box }: Parameters<typeof TextBox>[0] & { what: string }) {
  const [found, setFound] = useState<string | null>(null), [says, setSays] = useState<string | null>(null), [busy, setBusy] = useState(false), input = useRef<HTMLInputElement>(null);
  const open = async (f: File | undefined) => {
    if (!f) return;
    setFound(null); setSays("Reading it…"); setBusy(true);
    try {
      const x = await openFile(f);
      if (isKnown(x)) throw new Error("That's an export, so there are no words in it for this box. Send it to the coach instead.");
      if (x.url) URL.revokeObjectURL(x.url);
      const got = x.kind === "text" ? { found: true, text: x.text! } : await read("words", [x.blob!], what), text = got.text.trim();
      if (!got.found || !text) throw new Error("There was nothing in it that fits here.");
      setFound(text.slice(0, MOST)); setSays(text.length > MOST ? "It's long, so this is only the start of it." : null);
    } catch (e) { setSays((e as Error).message); } finally { setBusy(false); }
  };
  const add = () => {
    const text = (box.value.trim() ? box.value.replace(/\s+$/, "") + "\n" : "") + found;
    box.onChange(box.maxLength ? text.slice(0, box.maxLength) : text); setFound(null); setSays(null);
  };
  return <>
    <TextBox {...box} extra={<button type="button" className="micbtn clip" aria-label="Fill it in from a photo or file" disabled={busy} data-testid={(box.testId || "box") + "-attach"} onClick={() => input.current?.click()}>{ICONS.attach()}</button>} />
    <input ref={input} type="file" accept={ACCEPT} hidden data-testid={(box.testId || "box") + "-file"} onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
    {says && <p className="dim" role="status">{says}</p>}
    {found && <div className="outcome" data-testid={(box.testId || "box") + "-found"}><p><b>Found in it:</b></p><p className="asis">{found}</p>
      <div className="row"><button type="button" className="btn primary" data-testid={(box.testId || "box") + "-add"} onClick={add}>Add it</button><button type="button" className="btn" onClick={() => { setFound(null); setSays(null); }}>No</button></div></div>}
  </>;
}
