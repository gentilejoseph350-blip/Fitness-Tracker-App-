/* Start fresh: clear practice data before the real plan starts. */
import { useState } from "react";
import * as Store from "../data/store";
import { ICONS, toast, useStore } from "../components/common";
import { ExportButton } from "../components/Backup";
import { PlanLoader } from "../components/PlanLoader";
import { dayDate, todayDate } from "../lib/dates";

export function FreshView() {
  useStore();
  const today = todayDate(), all = Store.clearable();
  const [upTo, setUpTo] = useState(today), [picked, setPicked] = useState(() => new Set(all.filter((c) => c.on).map((c) => c.id)));
  const [busy, setBusy] = useState(false), [say, setSay] = useState<{ bad?: boolean; text: string } | null>(null);
  const count = (c: (typeof all)[number]) => c.days().filter((d) => d <= upTo).length;
  const here = all.map((c) => ({ c, n: count(c) })), going = here.filter((x) => x.n && picked.has(x.c.id));
  const words = (x: (typeof here)[number]) => x.n.toLocaleString("en-GB") + " " + (x.n === 1 ? x.c.one : x.c.many);
  const list = going.map(words), named = list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " and " + list[list.length - 1];
  const clear = async () => {
    if (!confirm("Delete " + named + (upTo === today ? "" : ", up to " + dayDate(upTo)) + "? This can't be undone.")) return;
    setBusy(true); setSay(null);
    try { await Store.clearData(going.map((x) => x.c.id), upTo); setSay({ text: "Cleared. " + named.replace(/^./, (x) => x.toUpperCase()) + " deleted." }); toast("Cleared"); }
    catch (e) { setSay({ bad: true, text: (e as Error).message }); }
    setBusy(false);
  };
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" href="#/settings" aria-label="Back to Settings">{ICONS.back()}</a><h1>Start fresh</h1></header>
      <p>Clear out practice data before your real plan starts. Your login, settings and what's under About you always stay.</p>
      <section className="panel"><h2>1. Keep a copy</h2><p className="dim">The free database has no backups, so export first if there's anything you might want again.</p><ExportButton /></section>
      <section className="panel"><h2>2. Choose what to clear</h2>
        <label className="inline"><span>Up to and including</span><input type="date" className="field date" value={upTo} max={today} data-testid="fresh-date" onChange={(e) => setUpTo(e.target.value || today)} /></label>
        <div className="list tight">{here.map((x) => (
          <label className={"listrow" + (x.n ? "" : " past")} key={x.c.id}><span><b>{x.c.name}</b><span className="dim">{x.n ? words(x) : "None"}</span></span>
            <input type="checkbox" className="tickbox" disabled={!x.n} checked={!!x.n && picked.has(x.c.id)} data-testid={"fresh-" + x.c.id} onChange={() => { const next = new Set(picked); if (!next.delete(x.c.id)) next.add(x.c.id); setPicked(next); setSay(null); }} /></label>
        ))}</div>
        {say && <p className={"outcome" + (say.bad ? " bad" : "")} role={say.bad ? "alert" : "status"} data-testid="fresh-says">{say.text}</p>}
        <button className="btn danger wide" disabled={busy || !going.length} data-testid="fresh-go" onClick={() => void clear()}>{busy ? "Clearing…" : going.length ? "Clear what's ticked" : "Nothing ticked to clear"}</button>
      </section>
      <section className="panel"><h2>3. Start your new plan</h2><p className="dim">{Store.basePlan() ? "You're on " + Store.basePlan()!.name + ". A new plan takes its place, and you can go back." : "You don't have a plan yet."}</p>
        <a className="btn primary wide" href="#/coach/plan">Build one with the coach</a><PlanLoader /></section>
    </div>
  );
}
