/* Choose what the Today screen shows, and in what order. */
import { useState } from "react";
import { homeParts, homeTiles, setHome, showTile, usualHome } from "../data/home";
import * as Store from "../data/store";
import { ICONS, Sheet } from "./common";
import { UpdateNeeded } from "./UpdateNeeded";

export function HomeSheet({ onClose }: { onClose: () => void }) {
  const [parts, setParts] = useState(homeParts), [tiles, setTiles] = useState(homeTiles);
  const change = (next: typeof parts) => { setParts(next); setHome(next); };
  const move = (i: number, by: number) => { const next = [...parts]; next.splice(i + by, 0, ...next.splice(i, 1)); change(next); };
  const flip = (id: (typeof tiles)[number]["id"], on: boolean) => { showTile(id, on); setTiles(homeTiles()); };
  const usual = JSON.stringify(parts) === JSON.stringify(usualHome());
  return (
    <Sheet title="Your Today screen" onClose={onClose}>
      {Store.needsStage1() ? <UpdateNeeded /> : <>
        <p className="dim">Switch parts on or off, and use the arrows to change the order.</p>
        <div className="list arrange">{parts.map((p, i) => (
          <div className="part" key={p.id}>
            <div className={"listrow" + (p.shown ? "" : " past")} data-testid={"home-" + p.id}>
              <span><b>{p.name}</b></span>
              <span className="end">
                <button className="iconbtn" aria-label={"Move " + p.name + " up"} disabled={!i} onClick={() => move(i, -1)}>{ICONS.up()}</button>
                <button className="iconbtn" aria-label={"Move " + p.name + " down"} disabled={i === parts.length - 1} onClick={() => move(i, 1)}>{ICONS.down()}</button>
                <button className="switch" role="switch" aria-checked={p.shown} aria-label={"Show " + p.name} onClick={() => change(parts.map((x) => (x === p ? { ...x, shown: !x.shown } : x)))} />
              </span>
            </div>
            {p.id === "glance" && p.shown && <div className="pills" role="group" aria-label="Tiles to show">{tiles.map((t) => <button key={t.id} aria-pressed={t.shown} data-testid={"show-tile-" + t.id} onClick={() => flip(t.id, !t.shown)}>{t.name}</button>)}</div>}
          </div>
        ))}</div>
        <button className="btn primary wide" onClick={onClose}>Done</button>
        {!usual && <button className="btn quiet wide" data-testid="home-reset" onClick={() => change(usualHome())}>Back to the standard layout</button>}
        <p className="dim center">You can also ask the coach to change this.</p>
      </>}
    </Sheet>
  );
}
