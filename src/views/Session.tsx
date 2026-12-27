import { useState } from "react";
import * as Store from "../data/store";
import { Choice, ICONS, NumInput, toast, useStore } from "../components/common";
import { SwapSheet } from "../components/SwapSheet";
import { relativeDate, todayDate } from "../lib/dates";
import { schemeText, unitWord, type PlanItem } from "../lib/plan";
import { num, setsText, type Effort } from "../lib/training";

const TYPE_DELAY = 700;
const EFFORTS: { v: Effort; text: string }[] = [{ v: "easy", text: "Easy" }, { v: "solid", text: "Solid" }, { v: "grind", text: "A grind" }];
const back = () => { if (history.length > 1) history.back(); else location.hash = "#/today"; };

export function SessionView({ id }: { id: string }) {
  useStore();
  const [swap, setSwap] = useState<PlanItem | "add" | null>(null);
  const w = Store.sessionByKey(id);
  if (!w || !w.snapshot) return <div className="view"><header className="top"><button className="iconbtn" aria-label="Back" onClick={back}>{ICONS.back()}</button></header><p>That session isn't in your plan. <a href="#/today">Back to Today</a></p></div>;
  const today = todayDate(), snap = w.snapshot;
  // The plan can only be changed from an unfinished session, today or later.
  const canSwap = !w.completed && w.date >= today;
  const planItems = Store.planOn(w.date)?.sessions.find((x) => x.key === snap.key);
  const inPlan = (i: PlanItem) => !!planItems && [planItems.items, ...(planItems.stages || []).map((x) => x.items)].some((l) => l.some((p) => p.id === i.id));
  const drills = snap.type === "swim";

  const finish = () => {
    // Numbers you typed but didn't tick still count as sets you did.
    for (const e of Store.workoutSets(w.key)) {
      const item = snap.items.find((i) => i.name === e.exercise);
      if (item && !e.done && e.amount.trim()) Store.editSet(w, item, e.index, { done: true });
    }
    // A class, swim or walk went for its usual time unless you say otherwise.
    if (w.minutes.trim() === "" && snap.type !== "weights") Store.editWorkout(w, { minutes: String(snap.minutes) });
    Store.setFinished(w, true);
    toast("Session finished");
    location.hash = "#/today";
  };

  return (
    <div className="view session">
      <header className="top">
        <button className="iconbtn" aria-label="Back" onClick={back}>{ICONS.back()}</button>
        <div className="grow"><h1>{w.title}</h1><p className="dim">{relativeDate(w.date, today)}{snap.stage && ", " + snap.stage}{w.completed && ", finished"}</p></div>
      </header>

      {snap.items.map((i, n) => drills
        ? <Drill key={i.id} w={w} item={i} />
        : <ExerciseBlock key={i.id} w={w} item={i} tip={n === 0} onSwap={canSwap && inPlan(i) ? () => setSwap(i) : undefined} />)}
      {canSwap && !drills && snap.type === "weights" && <button className="btn quiet wide" onClick={() => setSwap("add")}>Add an exercise</button>}

      <section className="panel wrap-up">
        <h2>How was it?</h2>
        <Choice label="How it felt" value={w.effort} options={EFFORTS} onChange={(v) => Store.editWorkout(w, { effort: w.effort === v ? null : v })} />
        <label className="inline" htmlFor="minutes"><span>Minutes</span>
          <NumInput id="minutes" className="field num" decimal={false} value={w.minutes} placeholder={String(snap.minutes)} saveKeys={[Store.workoutSaveKey(w)]} testId="minutes" onChange={(v) => Store.editWorkout(w, { minutes: v }, TYPE_DELAY)} /></label>
        <label className="label" htmlFor="notes">Notes</label>
        <textarea id="notes" className={"field" + (Store.queue.keyState(Store.workoutSaveKey(w))?.state === "failed" ? " fail" : "")} rows={3} placeholder="Anything worth remembering" value={w.notes} data-testid="notes" onChange={(e) => Store.editWorkout(w, { notes: e.target.value }, TYPE_DELAY)} />
      </section>
      <div className="finish"><button className={"btn wide big" + (w.completed ? "" : " primary")} data-testid="toggle-done" onClick={w.completed ? () => Store.setFinished(w, false) : finish}>{w.completed ? "Reopen session" : "Finish session"}</button></div>
      {swap && <SwapSheet session={snap.key} item={swap === "add" ? undefined : swap} add={swap === "add"} onClose={() => setSwap(null)} />}
    </div>
  );
}

function ExerciseBlock({ w, item, tip, onSwap }: { w: Store.Workout; item: PlanItem; tip: boolean; onSwap?: () => void }) {
  const [extra, setExtra] = useState(0);
  const t = Store.targetFor(item, w, w.date);
  const have = Store.setsOf(w.key, item.name);
  const count = Math.max(item.sets, have.length ? have[have.length - 1].index + 1 : 0) + extra;
  const weighted = item.load !== "none";
  const unit = item.load === "per_hand" ? "kg each" : item.load === "added" ? "+ kg" : "kg";

  /** What a blank box stands for: an earlier set today, otherwise last time's numbers. */
  const guess = (i: number) => {
    const before = have.filter((e) => e.index < i && e.weight.trim() !== "").pop();
    const g = t.sets[Math.min(i, t.sets.length - 1)];
    return { weight: before ? before.weight : num(g?.weight), amount: num(g?.amount) };
  };
  const tick = (i: number) => {
    const e = Store.setAt(w, item.name, i), g = guess(i);
    if (e?.done) { Store.editSet(w, item, i, { done: false }); return; }
    const weight = e?.weight.trim() ? e.weight : g.weight, amount = e?.amount.trim() ? e.amount : g.amount;
    const missing = !amount ? "amount" : item.load !== "added" && weighted && !weight ? "weight" : null;
    if (missing) {
      toast(missing === "weight" ? "Add the weight first." : "Add the " + unitWord(item.unit) + " first.");
      document.getElementById(missing + "-" + item.id + "-" + i)?.focus();
      return;
    }
    Store.editSet(w, item, i, { weight, amount, done: true });
  };

  return (
    <section className={"exercise" + (have.filter((e) => e.done).length >= item.sets ? " complete" : "")} data-testid={"ex-" + item.id}>
      <div className="split">
        <div><h2>{item.name}</h2><p className="dim">{schemeText(item)}{t.last && ". Last time " + setsText(t.last.sets, item.load)}</p></div>
        {onSwap && <button className="iconbtn" aria-label={"Swap or change " + item.name} data-testid={"swap-" + item.id} onClick={onSwap}>{ICONS.swap()}</button>}
      </div>
      {t.message && (t.up || tip || item.load === "added") && <p className={t.up ? "up" : "dim"}>{t.message}</p>}
      {item.note && <p className="dim">{item.note}</p>}
      <div className="sets">
        {Array.from({ length: count }, (_, i) => {
          const e = Store.setAt(w, item.name, i), g = guess(i), key = Store.setSaveKey(w, item.name, i), failed = Store.queue.keyState(key)?.state === "failed";
          return (
            <div className={"set" + (e?.done ? " done" : "")} key={i}>
              <span className="n">{i + 1}</span>
              {weighted && <label><NumInput id={"weight-" + item.id + "-" + i} className="field num" value={e?.weight || ""} placeholder={g.weight || (item.load === "added" ? "0" : "–")} saveKeys={[key]} ariaLabel={item.name + " set " + (i + 1) + " weight"} testId={"weight-" + item.id + "-" + i} onChange={(v) => Store.editSet(w, item, i, { weight: v }, TYPE_DELAY)} /><span>{unit}</span></label>}
              <label><NumInput id={"amount-" + item.id + "-" + i} className="field num" decimal={false} value={e?.amount || ""} placeholder={g.amount || "–"} saveKeys={[key]} ariaLabel={item.name + " set " + (i + 1) + " " + unitWord(item.unit)} testId={"amount-" + item.id + "-" + i} onChange={(v) => Store.editSet(w, item, i, { amount: v }, TYPE_DELAY)} /><span>{unitWord(item.unit)}</span></label>
              <button className={"tickbtn" + (failed ? " fail" : "")} aria-pressed={!!e?.done} aria-label={"Set " + (i + 1) + " done"} data-testid={"tick-" + item.id + "-" + i} onClick={() => tick(i)}>{ICONS.check()}</button>
              {e?.done && i === have.filter((x) => x.done).pop()?.index && (
                <div className="felt"><Choice label={"How set " + (i + 1) + " felt"} value={e.effort} options={EFFORTS} onChange={(v) => Store.editSet(w, item, i, { effort: e.effort === v ? null : v })} /></div>
              )}
            </div>
          );
        })}
      </div>
      <button className="btn quiet small" onClick={() => setExtra(extra + 1)}>Add a set</button>
    </section>
  );
}

/** Swim drills: one tap each. */
function Drill({ w, item }: { w: Store.Workout; item: PlanItem }) {
  const e = Store.setAt(w, item.name, 0);
  return (
    <button className={"drill" + (e?.done ? " done" : "")} aria-pressed={!!e?.done} data-testid={"drill-" + item.id} onClick={() => Store.editSet(w, item, 0, { done: !e?.done })}>
      <span className="tickbtn">{ICONS.check()}</span>
      <span><b>{item.name}</b><span className="dim">{schemeText(item)}{item.note && ". " + item.note}</span></span>
    </button>
  );
}
