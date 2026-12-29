/* QuickSwap.tsx — in the middle of a session and the machine's busy, or it hurts today. One tap
   puts something else in, with the same sets and reps, for that day only unless you say so. */
import { useState } from "react";
import * as Store from "../data/store";
import { Choice, ICONS, Sheet, toast } from "./common";
import { TextBox } from "./Mic";
import { insteadOf, standIns } from "../lib/exercises";
import { schemeText, type ChangeBody, type PlanItem } from "../lib/plan";
import { setsText } from "../lib/training";

/** `inPlan` = it's one of the plan's own exercises. The rest only live in this session.
    `onMore` opens the full panel, for sets, reps and dates. */
export function QuickSwap({ w, item, inPlan, onMore, onClose }: { w: Store.Workout; item: PlanItem; inPlan: boolean; onMore: () => void; onClose: () => void }) {
  const [keep, setKeep] = useState<"day" | "on">("day"), [own, setOwn] = useState(""), [error, setError] = useState<string | null>(null);
  const session = w.snapshot!.key, started = Store.setsStarted(w, item.name), left = Math.max(1, item.sets - started), day = keep === "day", names = w.snapshot!.items.map((i) => i.name);
  const change = (kind: "swap" | "skip", name = "") => {
    const x = { ...insteadOf(item, name) };
    // Part-way through it, the new one takes over the sets that are left.
    if (day && started) x.sets = left;
    const body: ChangeBody = kind === "swap" ? { kind: "set_exercise", payload: { session, item: item.id, exercise: x } } : { kind: "remove_exercise", payload: { session, item: item.id } };
    try {
      let undo: () => void;
      if (inPlan) { const id = Store.changePlan(body, w.date, day ? w.date : null); undo = () => Store.undoChange(id); }
      else {
        if (kind === "swap" && names.some((n) => n.toLowerCase() === name.toLowerCase())) throw new Error(name + " is already in this session.");
        undo = Store.swapInSession(w, item.id, kind === "swap" ? x : null);
      }
      toast(kind === "skip" ? "Taken out for today" : day ? "Swapped for today" : "Swapped from now on", undo); onClose();
    } catch (e) { setError((e as Error).message); }
  };
  const options = standIns(item, names);
  return (
    <Sheet title={"Swap " + item.name} onClose={onClose}>
      <p className="under dim">{started ? (item.sets > started ? "You've done " + started + " of " + item.sets + " sets. They stay, and the new one takes over." : "The sets you've done stay.") : "Same sets and reps: " + schemeText(item) + "."}</p>
      {inPlan && <Choice label="For how long" value={keep} options={[{ v: "day", text: "Just today" }, { v: "on", text: "From now on" }]} onChange={(v) => { setKeep(v); setError(null); }} />}
      {error && <p className="outcome bad" role="alert">{error}</p>}
      {options.length > 0 && <div className="list tight" data-testid="stand-ins">{options.map((o) => {
        const last = Store.lastTime(o.name, w, w.date), load = Store.loadOf(w, o.name);
        return (
          <button key={o.name} className="listrow" onClick={() => change("swap", o.name)}>
            <span><b>{o.name}</b><span className="dim">{[o.yours ? "in your plan" : o.kit, last && "last time " + setsText(last.sets.slice(0, 1), last.planned?.load || load)].filter(Boolean).join(", ")}</span></span><span className="chev">{ICONS.swap()}</span></button>
        );
      })}</div>}
      <label className="label" htmlFor="swap-own">{options.length ? "Something else" : "What are you doing instead?"}</label>
      <div className="typecode"><TextBox id="swap-own" testId="swap-own" value={own} maxLength={80} onChange={setOwn} placeholder="Say or type it" /><button className="btn" disabled={!own.trim()} data-testid="swap-own-go" onClick={() => change("swap", own.trim())}>Use it</button></div>
      <div className="row">
        <button className="btn" data-testid="swap-skip" onClick={() => change("skip")}>{started ? "Skip the rest" : day ? "Skip it today" : "Take it out"}</button>
        {inPlan && <button className="btn quiet" data-testid="swap-more" onClick={onMore}>Sets, reps or dates</button>}
      </div>
    </Sheet>
  );
}
