import { useState } from "react";
import * as Store from "../data/store";
import * as Garmin from "../data/garmin";
import { Choice, goBack, ICONS, NumInput, tie, toast, useStore } from "../components/common";
import { HowToButton } from "../components/HowTo";
import { FileBox } from "../components/FileBox";
import { NumBox, useSay } from "../components/Mic";
import { QuickSwap } from "../components/QuickSwap";
import { SwapSheet } from "../components/SwapSheet";
import { ShortSheet } from "../components/PlanSheets";
import { EFFORTS, SetSheet } from "../components/SetSheet";
import { RestTimer } from "../components/RestTimer";
import { WatchLines } from "../components/Watch";
import { shareHref } from "../data/share";
import * as Rest from "../lib/rest";
import { dayDate, relativeDate, todayDate } from "../lib/dates";
import { schemeText, unitWord, type PlanItem } from "../lib/plan";
import { spokenSet } from "../lib/spoken";
import { isMainLift, num, setsText } from "../lib/training";

const TYPE_DELAY = 700;
/** Delete a session after saying exactly what will go. */
export function askToDelete(w: Store.Workout): boolean {
  const sets = Store.workoutSets(w.key).filter((e) => e.done || e.weight || e.amount || e.note).length;
  const parts = [sets ? sets + (sets === 1 ? " set" : " sets") : "", w.notes.trim() ? "notes" : ""].filter(Boolean).join(" and ");
  if (!confirm("Delete " + w.title + ", " + dayDate(w.date) + "? " + (parts ? "Its " + parts + " will go with it. " : "") + "This can't be undone.")) return false;
  Store.deleteWorkout(w);
  toast("Session deleted");
  return true;
}
export function SessionView({ id }: { id: string }) {
  useStore();
  const [swap, setSwap] = useState<PlanItem | null>(null), [full, setFull] = useState<PlanItem | "add" | null>(null), [short, setShort] = useState(false);
  const w = Store.sessionByKey(id);
  if (!w || !w.snapshot) return <div className="view"><header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button></header><p>That session isn't in your plan. <a href="#/insights">Back to Insights</a></p></div>;
  const today = todayDate(), snap = w.snapshot, extra = Store.isExtra(w);
  // The plan can only be changed from an unfinished session, today or later.
  const canSwap = !w.completed && w.date >= today;
  const planItems = Store.planOn(w.date)?.sessions.find((x) => x.key === snap.key);
  const inPlan = (i: PlanItem) => !!planItems && [planItems.items, ...(planItems.stages || []).map((x) => x.items)].some((l) => l.some((p) => p.id === i.id));
  const drills = snap.type === "swim", canShorten = canSwap && !!planItems && (snap.items.length > 0 || snap.cut);

  const finish = () => {
    // Numbers you typed but didn't tick still count as sets you did.
    for (const e of Store.workoutSets(w.key)) {
      const item = snap.items.find((i) => i.name === e.exercise);
      if (item && !e.done && e.amount.trim()) Store.editSet(w, item, e.index, { done: true });
    }
    // A class, swim or walk went for its usual time unless you say otherwise. With a watch, it says.
    if (w.minutes.trim() === "" && snap.type !== "weights" && snap.minutes && !Garmin.isOn()) Store.editWorkout(w, { minutes: String(snap.minutes) });
    Store.setFinished(w, true);
    Rest.stop();
    location.replace("#/done/" + encodeURIComponent(w.sessionKey!));
  };

  return (
    <div className="view session">
      <header className="top">
        <button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button>
        <div className="grow"><h1>{w.title}</h1><p className="dim">{relativeDate(w.date, today)}{extra && ", not in your plan"}{snap.stage && ", " + snap.stage}{snap.cut && ", changed for today"}{w.completed && ", finished"}</p></div>
        <a className="iconbtn" href="#/coach" aria-label="Ask the coach" data-testid="ask-coach">{ICONS.coach()}</a>
      </header>
      {canShorten && <button className="btn small quiet lead" data-testid="short" onClick={() => setShort(true)}>{snap.cut ? "Change today's version" : "Short on time, or not feeling it?"}</button>}

      {snap.items.map((i, n) => drills
        ? <Drill key={i.id} w={w} item={i} />
        : <ExerciseBlock key={i.id} w={w} item={i} tip={n === 0} onSwap={canSwap || (!w.completed && !inPlan(i) && !!Store.workout(w.key)) ? () => setSwap(i) : undefined} />)}
      {(canSwap || extra) && !drills && snap.type === "weights" && <button className="btn quiet wide" onClick={() => setFull("add")}>Add an exercise</button>}

      <section className="panel wrap-up">
        <h2>How was it?</h2>
        <Choice label="How it felt" value={w.effort} options={EFFORTS} onChange={(v) => Store.editWorkout(w, { effort: w.effort === v ? null : v })} />
        <label className="inline" htmlFor="minutes"><span>Minutes</span>
          <NumBox id="minutes" className="field num" decimal={false} value={w.minutes} placeholder={String(Garmin.minutesFor(w)?.n || snap.minutes || "–")} saveKeys={[Store.workoutSaveKey(w)]} testId="minutes" onChange={(v) => Store.editWorkout(w, { minutes: v }, TYPE_DELAY)} /></label>
        <WatchLines w={w} />
        {Store.hasContent(w) && <label className="inline"><span>Date</span>
          <input type="date" className="field date" value={w.date} min={extra || w.date < (Store.currentPlan()?.plan.startsOn || "") ? undefined : Store.currentPlan()?.plan.startsOn} max={w.date > today ? w.date : today} data-testid="session-date" onChange={(e) => { if (e.target.value) Store.editWorkout(w, { date: e.target.value }, TYPE_DELAY); }} /></label>}
        <label className="label" htmlFor="notes">Notes</label>
        <FileBox what="notes on one training session, such as a class's workout written on a whiteboard" id="notes" rows={3} failed={Store.queue.keyState(Store.workoutSaveKey(w))?.state === "failed"} placeholder="Anything worth remembering" value={w.notes} testId="notes" onChange={(notes) => Store.editWorkout(w, { notes }, TYPE_DELAY)} />
      </section>
      {Store.workout(w.key) && <button className="btn danger wide" data-testid="delete-session" onClick={() => { if (askToDelete(w)) { Rest.stop(); goBack(); } }}>Delete this session</button>}
      <div className="finish"><RestTimer />{!w.completed ? <button className="btn primary wide big" data-testid="toggle-done" onClick={finish}>Finish session</button>
        : <div className="row"><button className="btn big" data-testid="toggle-done" onClick={() => Store.setFinished(w, false)}>Reopen</button><a className="btn primary big withicon center" data-testid="to-share" href={shareHref("session", w.key)}>{ICONS.share()}Share</a></div>}</div>
      {swap && <QuickSwap w={w} item={swap} inPlan={inPlan(swap)} onMore={() => { setFull(swap); setSwap(null); }} onClose={() => setSwap(null)} />}
      {full && <SwapSheet session={snap.key} item={full === "add" ? undefined : full} add={full === "add"} into={extra ? w : undefined} on={w.date} onClose={() => setFull(null)} />}
      {short && <ShortSheet session={snap.key} date={w.date} onClose={() => setShort(false)} />}
    </div>
  );
}

function ExerciseBlock({ w, item, tip, onSwap }: { w: Store.Workout; item: PlanItem; tip: boolean; onSwap?: () => void }) {
  const [rows, setRows] = useState(0);   // how many rows "Add a set" has asked for
  const [detail, setDetail] = useState<number | null>(null);
  const t = Store.targetFor(item, w, w.date);
  const have = Store.setsOf(w.key, item.name);
  const used = Math.max(item.sets, have.length ? have[have.length - 1].index + 1 : 0), count = Math.max(used, rows);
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
    if (e?.done) { Store.editSet(w, item, i, { done: false }); Rest.stop(); return; }
    const weight = e?.weight.trim() ? e.weight : g.weight, amount = e?.amount.trim() ? e.amount : g.amount;
    const missing = !amount ? "amount" : item.load !== "added" && weighted && !weight ? "weight" : null;
    if (missing) {
      toast(missing === "weight" ? "Add the weight first." : "Add the " + unitWord(item.unit) + " first.");
      document.getElementById(missing + "-" + item.id + "-" + i)?.focus();
      return;
    }
    Store.editSet(w, item, i, { weight, amount, done: true });
    const rest = Store.prefs().rest;
    if (rest.on && !w.completed && w.date === todayDate()) Rest.start(isMainLift(item) ? rest.main : rest.other, rest.sound);
  };

  /** Put what you said in the next sets you haven't ticked. Ticking them is still up to you. */
  const fill = (heard: string, over: boolean): string | null => {
    const s = over ? spokenSet(heard, { weighted, unit: item.unit }) : null, done = Store.setsOf(w.key, item.name).filter((e) => e.done), last = done[done.length - 1];
    if (!s) return null;
    if (!s.weight && !s.amount && !s.same) {
      if (!s.effort || !last) return null;
      Store.editSet(w, item, last.index, { effort: s.effort });
      return "Set " + (last.index + 1) + " marked as " + EFFORTS.find((e) => e.v === s.effort)!.text.toLowerCase() + ".";
    }
    let from = 0;
    while (Store.setAt(w, item.name, from)?.done) from++;
    const to = from + Math.min(s.sets || 1, 10) - 1, was = last || { weight: guess(from).weight, amount: guess(from).amount }, weight = s.weight ?? (s.same ? was.weight : undefined), amount = s.amount ?? (s.same ? was.amount : undefined);
    for (let i = from; i <= to; i++) Store.editSet(w, item, i, { ...(weighted && weight ? { weight } : {}), ...(amount ? { amount } : {}), ...(s.effort ? { effort: s.effort } : {}) });
    if (to >= count) setRows(to + 1);
    const what = [weighted && weight && weight + " " + unit, amount && amount + " " + unitWord(item.unit)].filter(Boolean).join(", ");
    return tie((to > from ? "Sets " + (from + 1) + " to " + (to + 1) : "Set " + (from + 1)) + ": " + what + ". Tick " + (to > from ? "them" : "it") + " if that's right.");
  };
  const say = useSay({ name: "Say it", hint: weighted ? "80 kilos for 8" : item.unit === "seconds" ? "45 seconds" : "12 " + unitWord(item.unit), fill, testId: "say-" + item.id });

  return (
    <section className={"exercise" + (have.filter((e) => e.done).length >= item.sets ? " complete" : "")} data-testid={"ex-" + item.id}>
      <div><h2>{item.name}</h2><p className="dim">{schemeText(item)}{t.last && ". Last time " + setsText(t.last.sets, item.load)}</p></div>
      <div className="tools"><HowToButton name={item.name} />{onSwap && <button className="btn small withicon" aria-label={"Swap " + item.name} data-testid={"swap-" + item.id} onClick={onSwap}>{ICONS.swap()}Swap</button>}{say.button}</div>
      {say.line}
      {t.message && (t.up || tip || item.load === "added") && <p className={t.up ? "up" : "dim"}>{t.message}</p>}
      {item.note && <p className="dim">{item.note}</p>}
      {!!t.last?.notes.length && <p className="quote">Last time you noted: {t.last.notes.join(". ")}</p>}
      <div className="sets">
        {Array.from({ length: count }, (_, i) => {
          const e = Store.setAt(w, item.name, i), g = guess(i), key = Store.setSaveKey(w, item.name, i), state = Store.queue.keyState(key)?.state, failed = state === "failed", waits = state === "waiting";
          return (
            <div className={"set" + (e?.done ? " done" : "")} key={i}>
              <button className="n" aria-label={"Set " + (i + 1) + " options: note or delete"} data-testid={"more-" + item.id + "-" + i} onClick={() => setDetail(i)}>{i + 1}</button>
              {weighted && <label className={unit.length > 4 ? "long" : undefined}><NumInput id={"weight-" + item.id + "-" + i} className="field num" value={e?.weight || ""} placeholder={g.weight || (item.load === "added" ? "0" : "–")} saveKeys={[key]} ariaLabel={item.name + " set " + (i + 1) + " weight"} testId={"weight-" + item.id + "-" + i} onChange={(v) => Store.editSet(w, item, i, { weight: v }, TYPE_DELAY)} /><span>{unit}</span></label>}
              <label className={unitWord(item.unit).length > 4 ? "long" : undefined}><NumInput id={"amount-" + item.id + "-" + i} className="field num" decimal={false} value={e?.amount || ""} placeholder={g.amount || "–"} saveKeys={[key]} ariaLabel={item.name + " set " + (i + 1) + " " + unitWord(item.unit)} testId={"amount-" + item.id + "-" + i} onChange={(v) => Store.editSet(w, item, i, { amount: v }, TYPE_DELAY)} /><span>{unitWord(item.unit)}</span></label>
              <button className={"tickbtn" + (failed ? " fail" : waits ? " waits" : "")} aria-pressed={!!e?.done} aria-label={"Set " + (i + 1) + " done" + (waits ? ", waiting for signal" : "")} data-testid={"tick-" + item.id + "-" + i} onClick={() => tick(i)}>{ICONS.check()}</button>
              {e?.done && i === have.filter((x) => x.done).pop()?.index && (
                <div className="felt"><Choice label={"How set " + (i + 1) + " felt"} value={e.effort} options={EFFORTS} onChange={(v) => Store.editSet(w, item, i, { effort: e.effort === v ? null : v })} />
                  <button className="iconbtn" aria-label={"Note on set " + (i + 1)} data-testid={"note-" + item.id + "-" + i} onClick={() => setDetail(i)}>{ICONS.note()}</button></div>
              )}
              {e?.note.trim() && <button className="setnote" onClick={() => setDetail(i)}>{e.note}</button>}
            </div>
          );
        })}
      </div>
      <div className="split"><button className="btn quiet small" data-testid={"add-set-" + item.id} onClick={() => setRows(count + 1)}>Add a set</button>
        {count > used ? <button className="btn quiet small" data-testid={"unadd-" + item.id} onClick={() => setRows(count - 1)}>Remove it</button> : tip && <span className="dim">Tap a set's number to note or delete it</span>}</div>
      {detail != null && <SetSheet w={w} item={item} index={detail} onRemoveBlank={detail >= used ? () => setRows(count - 1) : undefined} onDeleted={() => setRows(0)} onClose={() => setDetail(null)} />}
    </section>
  );
}

/** Swim drills: one tap each. */
function Drill({ w, item }: { w: Store.Workout; item: PlanItem }) {
  const e = Store.setAt(w, item.name, 0);
  return (
    <div className={"drill" + (e?.done ? " done" : "")}>
      <button aria-pressed={!!e?.done} data-testid={"drill-" + item.id} onClick={() => Store.editSet(w, item, 0, { done: !e?.done })}>
        <span className="tickbtn">{ICONS.check()}</span>
        <span><b>{item.name}</b><span className="dim">{schemeText(item)}{item.note && ". " + item.note}</span></span>
      </button>
      <HowToButton name={item.name} small />
    </div>
  );
}
