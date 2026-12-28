/* Choose what the Today screen shows, and in what order. */
import { useState } from "react";
import { homeParts, setHome } from "../data/home";
import * as Store from "../data/store";
import { ICONS, Sheet } from "./common";
import { UpdateNeeded } from "./UpdateNeeded";

export function HomeSheet({ onClose }: { onClose: () => void }) {
  const [parts, setParts] = useState(homeParts);
  const change = (next: typeof parts) => { setParts(next); setHome(next); };
  const move = (i: number, by: number) => { const next = [...parts]; next.splice(i + by, 0, ...next.splice(i, 1)); change(next); };
  return (
    <Sheet title="Your Today screen" onClose={onClose}>
      {Store.needsStage1() ? <UpdateNeeded /> : <>
        <div className="list arrange">{parts.map((p, i) => (
          <div className={"listrow" + (p.shown ? "" : " past")} key={p.id} data-testid={"home-" + p.id}>
            <span><b>{p.name}</b></span>
            <span className="end">
              <button className="iconbtn" aria-label={"Move " + p.name + " up"} disabled={!i} onClick={() => move(i, -1)}>{ICONS.up()}</button>
              <button className="iconbtn" aria-label={"Move " + p.name + " down"} disabled={i === parts.length - 1} onClick={() => move(i, 1)}>{ICONS.down()}</button>
              <button className="switch" role="switch" aria-checked={p.shown} aria-label={"Show " + p.name} onClick={() => change(parts.map((x) => (x === p ? { ...x, shown: !x.shown } : x)))} />
            </span>
          </div>
        ))}</div>
        <p className="dim">You can also ask the coach to change this.</p>
        <button className="btn primary wide" onClick={onClose}>Done</button>
      </>}
    </Sheet>
  );
}
