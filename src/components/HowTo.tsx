/* HowTo.tsx — how to do an exercise: two simple pictures and a few tips. The pictures and tips
   are in lib/howto.ts, which loads the first time you open one. */
import { useEffect, useState } from "react";
import { known, MUSCLES, type Muscle } from "../lib/exercises";
import type { Pose, HowTo } from "../lib/howto";
import { ICONS, Sheet } from "./common";

type Lib = typeof import("../lib/howto");
let loaded: Lib | null = null;
const list = (w: string[]) => (w.length > 1 ? w.slice(0, -1).join(", ") + " and " + w[w.length - 1] : w[0] || "");
const names = (m: Muscle[]) => list(m.map((x) => MUSCLES[x].name.toLowerCase()));

function Picture({ lib, how, pose, works, label }: { lib: Lib; how: HowTo; pose: Pose; works: Muscle[]; label: string }) {
  return (
    <svg className="pose" viewBox={lib.frame(how).join(" ")} role="img" aria-label={label}>
      {lib.marks(pose, how, works).map((m, i) => <path key={i} d={m.d} className={"p-" + m.tone + (m.fill ? " full" : "")} strokeWidth={m.w || 0} />)}
    </svg>
  );
}
export function HowToSheet({ name, onClose }: { name: string; onClose: () => void }) {
  const [lib, setLib] = useState(loaded), [lost, setLost] = useState(false);
  useEffect(() => { if (!loaded) import("../lib/howto").then((m) => { loaded = m; setLib(m); }, () => setLost(true)); }, []);
  const k = known(name), id = k?.how || lib?.swimHow(name), how = (id && lib?.HOWTO[id]) || null, works = k?.main || [];
  const other = how && k && how.name.toLowerCase() !== name.toLowerCase() && k.name.toLowerCase() !== name.toLowerCase();
  return (
    <Sheet title={name} onClose={onClose}>
      {k && <p className="under dim" data-testid="how-works">Works your {names(k.main)}{k.also.length > 0 && ", helped by your " + names(k.also)}.</p>}
      {how && lib ? <>
        <div className={"poses" + (how.b ? "" : " one")}>
          <figure><Picture lib={lib} how={how} pose={how.a} works={works} label={how.b ? "Where it starts" : "The position to hold"} /><figcaption>{how.b ? "Start" : "Hold this"}</figcaption></figure>
          {how.b && <figure><Picture lib={lib} how={how} pose={how.b} works={works} label="Where it goes" /><figcaption>Then</figcaption></figure>}
        </div>
        <ul className="tips" data-testid="how-tips">{how.tips.map((t) => <li key={t}>{t}</li>)}</ul>
        <p className="dim">{works.length > 0 && "Blue shows what's working. "}{other && "The picture shows " + how.name.charAt(0).toLowerCase() + how.name.slice(1) + ", which is done the same way. "}A sharp pain means stop and swap it. If it doesn't settle, see a physio or your GP.</p>
      </> : lost ? <p>The pictures couldn't load. Try again when there's signal.</p> : !lib ? <p className="dim">Loading…</p>
        : <><p>There's no picture for this one yet. The coach can talk you through it.</p>
          <a className="btn primary wide" href={"#/coach/" + encodeURIComponent("say:How do I do " + name + " properly?")} data-testid="how-ask">Ask the coach</a></>}
      <button className="btn wide" onClick={onClose}>Got it</button>
    </Sheet>
  );
}
/** A small "How to" button that opens it. */
export function HowToButton({ name, small }: { name: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    {small ? <button type="button" className="iconbtn" aria-label={"How to do " + name} onClick={() => setOpen(true)}>{ICONS.how()}</button>
      : <button type="button" className="btn small withicon" aria-label={"How to do " + name} data-testid="how-to" onClick={() => setOpen(true)}>{ICONS.how()}How to</button>}
    {open && <HowToSheet name={name} onClose={() => setOpen(false)} />}
  </>;
}
