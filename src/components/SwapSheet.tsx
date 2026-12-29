/* Swap or change an exercise, from a date you choose. Shows exactly what will happen
   before anything changes; every change can be undone, straight away or later in Settings. */
import { useState } from "react";
import * as Store from "../data/store";
import { Choice, Sheet, toast } from "./common";
import { TextBox, useSay } from "./Mic";
import { describeChange, exerciseProblem, schemeText, type ChangeBody, type Exercise, type PlanItem } from "../lib/plan";
import { dayDate, todayDate } from "../lib/dates";
import { spokenScheme } from "../lib/spoken";

type When = "day" | "onwards";
const plain = ({ name, sets, min, max, unit, load, inc, perSide, scheme, note }: Exercise): Exercise =>
  ({ name, sets, min, max, unit, load, inc, ...(perSide ? { perSide } : {}), ...(scheme ? { scheme } : {}), ...(note ? { note } : {}) });

/** `into` = a session that isn't in the plan: the exercise goes in that one and nowhere else.
    `on` = opened from the session on that day, so it starts out as a change for that day only. */
export function SwapSheet({ session, item, add, into, on, onClose }: { session: string; item?: PlanItem; add?: boolean; into?: Store.Workout; on?: string; onClose: () => void }) {
  const today = todayDate();
  const plan = Store.currentPlan()?.plan;
  const legs = plan?.sessions.find((s) => s.key === session)?.legs;
  const blank: Exercise = { name: "", sets: 3, min: 8, max: 12, unit: "reps", load: "kg", inc: legs ? 5 : 2.5 };
  const [e, setE] = useState<Exercise>(item ? plain(item) : blank);
  const [text, setText] = useState({ sets: String(e.sets), min: e.min == null ? "" : String(e.min), max: e.max == null ? "" : String(e.max) });
  const [when, setWhen] = useState<When>(on ? "day" : "onwards");
  const [error, setError] = useState<string | null>(null);
  const [from, setFrom] = useState(on && on >= today ? on : plan && today < plan.startsOn ? plan.startsOn : today);
  const [id] = useState(() => "added-" + crypto.randomUUID().slice(0, 8));

  const pick = (x: Exercise) => { setE(plain(x)); setText({ sets: String(x.sets), min: x.min == null ? "" : String(x.min), max: x.max == null ? "" : String(x.max) }); };
  const say = useSay({ name: "Say the sets", hint: "3 sets of 8 to 12", fill: (heard, done) => { const got = spokenScheme(heard); if (!Object.keys(got).length) return null; if (done) setText({ ...text, ...got }); return "Filled in. Check it before you save."; } });
  const whole = (t: string) => (t.trim() === "" ? null : /^\d+$/.test(t.trim()) ? Number(t) : NaN);
  const min = whole(text.min), max = whole(text.max);
  const custom = !(min === e.min && max === e.max);
  const full: Exercise = { ...e, name: e.name.trim(), sets: whole(text.sets) ?? NaN, min, max, ...(custom ? { scheme: undefined } : {}) };
  const body: ChangeBody = add || !item ? { kind: "add_exercise", payload: { session, id, exercise: plain(full) } } : { kind: "set_exercise", payload: { session, item: item.id, exercise: plain(full) } };
  const same = !!item && JSON.stringify(plain(item)) === JSON.stringify(plain(full));
  const twice = into?.snapshot?.items.some((i) => i.name.toLowerCase() === full.name.toLowerCase()) ? full.name + " is already in this session." : null;
  const problem = same ? null : into ? exerciseProblem(plain(full)) || twice : Store.changeBlocked(body, from);
  const planThen = Store.planOn(from);

  const go = (b: ChangeBody) => {
    try { const c = Store.changePlan(b, from, when === "day" ? from : null); toast(when === "day" ? "Changed for that day" : "Plan changed", () => Store.undoChange(c)); onClose(); }
    catch (err) { setError((err as Error).message); }
  };
  const remove = () => {
    if (!item || !confirm("Take " + item.name + " out of this session " + (when === "day" ? "on " + dayDate(from) : "from " + dayDate(from) + " onwards") + "? Past sessions stay as they are, and you can undo it.")) return;
    go({ kind: "remove_exercise", payload: { session, item: item.id } });
  };

  return (
    <Sheet title={item ? "Change " + item.name : "Add an exercise"} onClose={onClose}>
      {!!item?.alts?.length && (
        <div className="alts">
          <p className="label">Swap for</p>
          {item.alts.map((a) => (
            <button type="button" key={a.name} className="alt" aria-pressed={e.name === a.name} onClick={() => pick(e.name === a.name ? item : a)}>
              <span>{a.name}</span><span className="dim">{schemeText(a)}</span>
            </button>
          ))}
        </div>
      )}
      <label className="label" htmlFor="ex-name">{item ? "Or type your own" : "Exercise"}</label>
      <TextBox id="ex-name" value={e.name} maxLength={80} onChange={(name) => setE({ ...e, name })} testId="swap-name" />
      <div className="three">
        {(["sets", "min", "max"] as const).map((k) => (
          <label key={k}><span className="label">{k === "sets" ? "Sets" : k === "min" ? "From" : "To"}{k !== "sets" && <span className="dim"> {e.unit}</span>}</span>
            <input className="field num" inputMode="numeric" value={text[k]} onChange={(v) => setText({ ...text, [k]: v.target.value })} /></label>
        ))}
      </div>
      <div className="say">{say.button}{say.line}</div>
      {(e.unit === "reps" || e.unit === "seconds") && <Choice label="Counted in" value={e.unit} onChange={(unit) => setE({ ...e, unit })} options={[{ v: "reps", text: "Reps" }, { v: "seconds", text: "Seconds" }]} />}
      <p className="label">Weight</p>
      <Choice label="Weight type" value={e.load} onChange={(load) => setE({ ...e, load, inc: load === "none" ? 0 : legs && load === "kg" ? 5 : 2.5 })}
        options={[{ v: "kg", text: "Total kg" }, { v: "per_hand", text: "Per hand" }, { v: "added", text: "Added" }, { v: "none", text: "None" }]} />
      {into ? null : <><p className="label">When</p>
      <Choice label="When" value={when} onChange={setWhen} options={[{ v: "day", text: "Just one day" }, { v: "onwards", text: "From a date on" }]} />
      <input type="date" className="field" aria-label={when === "day" ? "Which day" : "Starting from"} value={from} min={today} max={plan?.endsOn} onChange={(v) => setFrom(v.target.value || today)} data-testid="swap-from" /></>}
      <p className={"outcome" + (problem ? " bad" : "")} role="status">
        {same ? "Pick a swap, or change the sets or reps." : problem || (into ? "Goes in this session only." : (planThen ? describeChange(planThen, body) + ". " : "") + (when === "day" ? "Only on " + dayDate(from) + "." : "From " + dayDate(from) + " onwards. Past sessions stay as they are."))}
      </p>
      {error && <p className="outcome bad" role="alert">{error}</p>}
      <button className="btn primary wide" disabled={same || !!problem} onClick={() => { if (into) { Store.addToSession(into, plain(full)); onClose(); } else go(body); }} data-testid="swap-confirm">{item ? "Make the change" : "Add it"}</button>
      {item && <button className="btn quiet wide" onClick={remove}>Take it out of the session</button>}
    </Sheet>
  );
}
