/* The coach's suggestions, each with its reasons. Insights shows the one that matters most, and the
   rest are a tap away here and on the Coach tab. The rules are in lib/suggest.ts. */
import { useState } from "react";
import * as Suggest from "../data/suggest";
import type { Suggestion } from "../lib/suggest";
import { CallCard } from "./CallCard";
import { Sheet, tie, toast } from "./common";

const HIDDEN: Record<number, string> = { 1: "Hidden for today", 2: "Hidden for 2 days", 7: "Hidden for a week" };
function One({ s, onGo, head, tell = toast }: { s: Suggestion; onGo?: () => void; head?: React.ReactNode; tell?: (said: string, undo?: () => void) => void }) {
  const act = s.act, away = () => { Suggest.putOff(s.id, s.away); tell(HIDDEN[s.away], () => Suggest.bringBack(s.id)); };
  const go = () => {
    if (act!.do.what === "go") { onGo?.(); location.hash = act!.do.href; return; }
    try { const { said, undo } = Suggest.carryOut(s.id, act!.do); tell(said, undo); } catch (e) { tell((e as Error).message); }
  };
  return (
    <section className="card in-plain advice" data-testid={"card-" + s.id}>
      {head}
      <h2>{s.title}</h2>
      <p>{tie(s.why)}</p>
      <div className="row">{act && <button className="btn small" data-testid="card-do" onClick={go}>{act.label}</button>}<button className={"btn small" + (act ? " quiet" : "")} data-testid="card-away" onClick={away}>{act ? "Not now" : "Got it"}</button></div>
    </section>
  );
}
/** Every suggestion there is. `call` adds the coach's call on top, where it isn't already on screen. */
export function SuggestionsSheet({ today, call, onClose }: { today: string; call?: boolean; onClose: () => void }) {
  const all = Suggest.suggestedNow(today), [did, setDid] = useState<{ said: string; undo?: () => void } | null>(null);   // said here, because nothing behind a sheet can be tapped
  return (
    <Sheet title="Suggestions" onClose={onClose}>
      {did && <p className="outcome" role="status">{did.said}. {did.undo && <button className="link" onClick={() => { did.undo!(); setDid(null); }}>Undo</button>}</p>}
      {call && <CallCard today={today} />}
      {all.map((s) => <One key={s.id} s={s} onGo={onClose} tell={(said, undo) => setDid({ said: said.replace(/\.$/, ""), undo })} />)}
      {!all.length && <p>{call ? "Nothing else to suggest right now." : "That's everything for now."}</p>}
      <p className="dim">These come from what you've logged, by simple rules. They're suggestions, not medical advice. For pain or illness, see a professional.</p>
    </Sheet>
  );
}
export function CoachCards({ today }: { today: string }) {
  const [open, setOpen] = useState(false), all = Suggest.suggestedNow(today);
  return <>
    {all.length > 0 && <One s={all[0]} head={<div className="split"><p className="label">Coach's suggestion</p>{all.length > 1 && <button className="more" data-testid="all-cards" onClick={() => setOpen(true)}>{"See all " + all.length}</button>}</div>} />}
    {open && <SuggestionsSheet today={today} onClose={() => setOpen(false)} />}
  </>;
}
