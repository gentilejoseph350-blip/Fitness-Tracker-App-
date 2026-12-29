/* Start fresh: erase practice data and begin a new plan from its first day. One page, four steps,
   and nothing goes until you press the red button and then confirm what's listed.

   It all turns on one date, day one. Anything dated before it can be erased, and from that day on
   nothing older counts towards anything, even if you kept it or Garmin sends it again. */
import { useState } from "react";
import * as Store from "../data/store";
import { ICONS, Sheet, toast, useStore } from "../components/common";
import { ExportButton } from "../components/Backup";
import { PlanPreview, PlanUpload } from "../components/PlanUpload";
import { Chip, type Area, type IconName } from "../components/Widgets";
import { addDays, dayDate, isDate, localDay, longDate, todayDate } from "../lib/dates";
import { phaseFrom, programme, type Plan } from "../lib/plan";
import { startToSuggest } from "../lib/planRead";

const LOOK: Record<string, [Area, IconName]> = { sessions: ["train", "weights"], weight: ["body", "scale"], results: ["body", "ruler"], food: ["food", "food"], chat: ["plain", "coach"], plans: ["train", "plan"], photos: ["body", "camera"], best: ["train", "trophy"], foods: ["food", "food"], meals: ["food", "food"], garmin: ["rest", "watch"], changes: ["train", "plan"], old: ["train", "history"] };
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1]);

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return <section className={"panel step" + (done ? " done" : "")}><h2><span className="stepn">{done ? ICONS.check() : n}</span>{title}</h2>{children}</section>;
}

export function FreshView() {
  useStore();
  const today = todayDate(), prefs = Store.prefs(), base = Store.basePlan();
  const [dayOne, setDayOne] = useState(() => startToSuggest(today, prefs.startedOn, base?.startsOn || null)), all = Store.clearable();
  const [picked, setPicked] = useState(() => new Set(all.filter((c) => c.on).map((c) => c.id))), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [did, setDid] = useState<string | null>(null), [bad, setBad] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const here = all.map((c) => ({ c, n: c.days().filter((d) => d < dayOne).length })), going = here.filter((x) => x.n && picked.has(x.c.id)), staying = here.filter((x) => x.n && !picked.has(x.c.id));
  const words = (x: (typeof here)[number]) => x.n.toLocaleString("en-GB") + " " + (x.n === 1 ? x.c.one : x.c.many);
  const exported = !!prefs.lastExportAt && localDay(prefs.lastExportAt) === today, set = prefs.startedOn === dayOne;
  // The plan you've loaded for this start, and the one you were on before it.
  const ready = base && base.startsOn >= dayOne ? base : null, was: Plan | null = Store.planAside() || (base && !ready ? Store.uncut(today) : null);
  const start = () => { const garmin = going.some((x) => x.c.id === "garmin"); Store.setPrefs({ startedOn: dayOne, ...(garmin ? { garmin: { ...Store.prefs().garmin, from: dayOne < today ? dayOne : today } } : {}) }); };
  const erase = async () => {
    setBusy(true); setBad(null);
    const what = list(going.map(words));
    try { await Store.clearData(going.map((x) => x.c.id), addDays(dayOne, -1)); start(); setDid("Erased: " + what + "."); toast("Erased"); setAsking(false); }
    catch (e) { setBad((e as Error).message); setAsking(false); }
    setBusy(false);
  };
  const flip = (id: string) => { const next = new Set(picked); if (!next.delete(id)) next.add(id); setPicked(next); setDid(null); setBad(null); };
  const boxes = (on: boolean) => <div className="picks">{here.filter((x) => x.c.on === on).map((x) => {
    const [area, icon] = LOOK[x.c.id] || ["plain", "note"], goes = !!x.n && picked.has(x.c.id);
    return <button type="button" role="checkbox" aria-checked={goes} key={x.c.id} className={"pick in-" + area} disabled={!x.n} data-testid={"fresh-" + x.c.id} onClick={() => flip(x.c.id)}><Chip icon={icon} /><b>{x.c.name}</b><span className="dim">{x.n ? words(x) : "None"}</span><i>{goes && ICONS.check()}</i></button>;
  })}</div>;
  const erased = set && !going.length;
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" href="#/settings" aria-label="Back to Settings">{ICONS.back()}</a><h1>Start fresh</h1></header>
      <section className="card in-train"><label className="inline"><span><b>Day one</b><span className="dim">the first day of your new programme</span></span><input type="date" className="field date" value={dayOne} data-testid="fresh-date" onChange={(e) => { if (isDate(e.target.value)) { setDayOne(e.target.value); setDid(null); setBad(null); } }} /></label>
        <p className="dim">You can erase anything from before {longDate(dayOne)}. From then on, only new entries count.</p></section>

      <Step n={1} title="Keep a copy" done={exported}><p className="dim">{exported ? "You exported everything today." : "Erased means gone, so save a copy first if you might want any of it."}</p><ExportButton quiet={exported} /></Step>

      <Step n={2} title="Choose what to erase" done={erased}>{boxes(true)}
        <details className="old"><summary>More you can erase</summary>{boxes(false)}</details>
        <p className="dim">Your login, settings and what's under About you always stay.{!picked.has("garmin") && (here.find((x) => x.c.id === "garmin")?.n || 0) > 0 && " Older Garmin days stay too, only to know what's usual for you. They don't count towards the new plan."}</p></Step>

      <Step n={3} title="Erase it" done={erased}>
        {did && <p className="outcome" role="status" data-testid="fresh-says">{did}</p>}{bad && <p className="outcome bad" role="alert" data-testid="fresh-says">{bad}</p>}
        {going.length ? <><p className="dim">Nothing goes until you confirm.</p><button type="button" className="btn erase wide" data-testid="fresh-go" onClick={() => setAsking(true)}>Erase {going.length === 1 ? words(going[0]) : going.length + " kinds of data"}</button></>
          : set ? <p>{dayOne > today ? "You're set to count from " : "Counting from "}{longDate(dayOne)}.{!did && " There's nothing chosen to erase."}</p>
          : <><p className="dim">There's nothing chosen to erase. You can still count only from day one.</p><button type="button" className="btn wide" data-testid="fresh-count" onClick={() => { start(); toast("Counting from " + dayDate(dayOne)); }}>Count from {dayDate(dayOne)}</button></>}
        {prefs.startedOn && <button type="button" className="btn quiet wide" data-testid="fresh-all" onClick={() => { const before = Store.prefs().startedOn; Store.setPrefs({ startedOn: null }); toast("Everything counts again", () => Store.setPrefs({ startedOn: before })); }}>Count everything again</button>}
      </Step>

      <Step n={4} title="Load your new plan" done={!!ready}>
        {ready && !again ? <><p data-testid="fresh-ready"><b>{ready.name}</b><br />{programme(ready, today).state === "before" ? "Week 1 starts " + longDate(ready.startsOn) + "." : programme(ready, today).text + "."}</p>
          <div className="row"><a className="btn primary" href="#/plan">See your plan</a><button type="button" className="btn" onClick={() => setAgain(true)}>Load a different one</button></div></>
          : <NewPlan was={was} from={dayOne} onDone={() => setAgain(false)} />}
      </Step>

      {asking && <Sheet title="Erase for good?" onClose={() => setAsking(false)} mayClose={() => !busy}>
        <p>This deletes, from before {longDate(dayOne)}:</p>
        <ul className="going">{going.map((x) => <li key={x.c.id} className={"in-" + (LOOK[x.c.id]?.[0] || "plain")}><Chip icon={LOOK[x.c.id]?.[1] || "note"} /><b>{words(x)}</b></li>)}</ul>
        {staying.length > 0 && <p className="dim">You're keeping {list(staying.map(words))}.</p>}
        {!exported && <p className="outcome">You haven't saved a copy today. This can't be undone.</p>}
        <button type="button" className="btn erase wide" disabled={busy} data-testid="fresh-yes" onClick={() => void erase()}>{busy ? "Erasing…" : "Erase now"}</button>
        <button type="button" className="btn quiet wide" disabled={busy} onClick={() => setAsking(false)}>Keep it all</button>
      </Sheet>}
    </div>
  );
}

/** A new plan from a file, the one you were on from another day, or one built with the coach. */
function NewPlan({ was, from, onDone }: { was: Plan | null; from: string; onDone: () => void }) {
  const [old, setOld] = useState(false);
  if (old && was) return <PlanPreview plan={was} from={from} onCancel={() => setOld(false)} onUse={() => { toast("Plan loaded"); setOld(false); onDone(); }} />;
  return <>
    <PlanUpload from={from} onDone={(p) => p && onDone()} />
    {was && <button type="button" className="btn wide" data-testid="plan-again" onClick={() => setOld(true)}>Use {was.name} again, from {phaseFrom(was, from).name}</button>}
    <a className="btn quiet wide" href="#/coach/plan">Build one with the coach</a>
  </>;
}
