/* Every change to the plan, newest first, with Undo. Opened from Settings. */
import * as Store from "../data/store";
import { goBack, ICONS, toast, useStore } from "../components/common";
import { dayDate } from "../lib/dates";

export function ChangesView() {
  useStore();
  const changes = Store.planChanges();
  return (
    <div className="view">
      <header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button><div className="grow"><h1>Changes to your plan</h1><p className="dim">Undo any of them. Past sessions stay as they were.</p></div></header>
      <section data-testid="plan-changes">
        {!changes.length && <p className="dim">None yet. Swap an exercise or move a session and it shows up here.</p>}
        <div className="list">{changes.map((c) => (
          <div key={c.id} className={"listrow" + (c.undoneAt ? " past" : "")}>
            <span><b>{c.summary.replace(/ × /g, "\u00a0×\u00a0")}</b><span className="dim">{c.undoneAt ? "Undone" : c.kind === "move_session" ? "Moved " + dayDate(c.createdAt.slice(0, 10)) : c.to ? "Only on " + dayDate(c.from) : "From " + dayDate(c.from)}{c.source === "chat" && ", with the coach"}</span></span>
            {!c.undoneAt && <button className="btn small" onClick={() => { Store.undoChange(c.id); toast("Undone. Past sessions stay as they were."); }}>Undo</button>}
          </div>
        ))}</div>
      </section>
    </div>
  );
}
