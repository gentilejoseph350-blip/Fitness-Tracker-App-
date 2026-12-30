/* Your widgets, as a list: add one, take one off, or use the arrows to change the order. Dragging
   them about on the screen itself does the same (WidgetGrid.tsx). This is for anyone who'd rather
   not, or can't. */
import { homeKind, homeParts, setHome, showWidget, usualHome } from "../data/home";
import * as Store from "../data/store";
import { ICONS, Sheet } from "./common";
import { UpdateNeeded } from "./UpdateNeeded";
import { Chip } from "./Widgets";

export function HomeSheet({ onClose }: { onClose: () => void }) {
  const parts = homeParts(), on = parts.filter((p) => p.shown), off = parts.filter((p) => !p.shown), usual = JSON.stringify(parts) === JSON.stringify(usualHome());
  const move = (i: number, by: number) => { const next = [...on]; next.splice(i + by, 0, ...next.splice(i, 1)); setHome([...next, ...off]); };
  const row = (p: (typeof parts)[number], end: React.ReactNode) => {
    const k = homeKind(p.id);
    return <div key={p.id} className={"widgetrow in-" + k.area} data-testid={"home-" + p.id}><Chip icon={k.icon} /><span className="grow"><b>{p.name}</b><span className="dim">{k.about}</span></span>{end}</div>;
  };
  return (
    <Sheet title="Your widgets" onClose={onClose}>
      {Store.needsStage1() ? <UpdateNeeded /> : <>
        {off.length > 0 && <><h3>Add one</h3>
          <div className="list">{off.map((p) => row(p, <button className="roundbtn add" aria-label={"Add " + p.name} data-testid={"add-" + p.id} onClick={() => showWidget(p.id, true)}>{ICONS.plus()}</button>))}</div></>}
        <h3>On your screen</h3>
        {!on.length && <p className="dim">Nothing yet. Add one from the list above.</p>}
        <div className="list">{on.map((p, i) => row(p, <span className="end">
          <button className="iconbtn" aria-label={"Move " + p.name + " up"} disabled={!i} onClick={() => move(i, -1)}>{ICONS.up()}</button>
          <button className="iconbtn" aria-label={"Move " + p.name + " down"} disabled={i === on.length - 1} onClick={() => move(i, 1)}>{ICONS.down()}</button>
          <button className="roundbtn" aria-label={"Take off " + p.name} data-testid={"remove-" + p.id} onClick={() => showWidget(p.id, false)}>{ICONS.minus()}</button>
        </span>))}</div>
        <button className="btn primary wide" onClick={onClose}>Done</button>
        {!usual && <button className="btn quiet wide" data-testid="home-reset" onClick={() => setHome(usualHome())}>Back to the standard layout</button>}
        <p className="dim center">You can also ask the coach to change this.</p>
      </>}
    </Sheet>
  );
}
