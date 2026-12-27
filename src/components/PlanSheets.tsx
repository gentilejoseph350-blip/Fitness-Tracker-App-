/* Small forms that edit the plan: put a session on another day, the goal, and the
   check-in dates. Each says what it will do first, and each can be undone on the Plan screen. */
import { useState } from "react";
import * as Store from "../data/store";
import { NumInput, Sheet, toast } from "./common";
import { UpdateNeeded } from "./UpdateNeeded";
import { addDays, dayDate, todayDate } from "../lib/dates";
import { goalWeight, type ChangeBody, type PlannedCheckIn, type PlanSession } from "../lib/plan";
import { num } from "../lib/training";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function MoveSheet({ session, onClose }: { session: PlanSession; onClose: () => void }) {
  const today = todayDate(), plan = Store.basePlan()!;
  const first = plan.startsOn > today ? plan.startsOn : today;
  const already = Store.moves(today).find((m) => m.key === session.key);
  const [day, setDay] = useState(already?.day || addDays(first, 1));
  const [error, setError] = useState<string | null>(null);
  const problem = Store.changeBlocked({ kind: "move_session", payload: { session: session.key, day } }, first);
  if (Store.needsStage1()) return <Sheet title={"Move " + session.name} onClose={onClose}><UpdateNeeded /></Sheet>;
  const go = () => {
    try { Store.moveSession(session.key, day); toast(session.name + " is now on " + dayDate(day)); onClose(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Sheet title={"Move " + session.name} onClose={onClose}>
      <label className="label" htmlFor="move-day">Do it on</label>
      <input id="move-day" type="date" className="field" value={day} min={first} max={plan.endsOn} data-testid="move-day" onChange={(e) => setDay(e.target.value || day)} />
      {session.days && session.days.length < 7 && <p className="dim">{session.name} runs on {session.days.map((d) => DAYS[d - 1]).join(", ")}.</p>}
      <p className={"outcome" + (problem || error ? " bad" : "")} role="status">{error || problem || "The app will suggest it on " + dayDate(day) + ". The rest of your plan stays where it is."}</p>
      <button className="btn primary wide" disabled={!!problem} onClick={go} data-testid="move-confirm">Move it</button>
      {already && <button className="btn quiet wide" onClick={() => { Store.undoChange(already.id); toast("Move undone"); onClose(); }}>Undo the move to {dayDate(already.day)}</button>}
    </Sheet>
  );
}

export function GoalSheet({ onClose }: { onClose: () => void }) {
  const today = todayDate(), base = Store.basePlan()!, from = base.startsOn > today ? base.startsOn : today;
  const plan = Store.planOn(from)!, kg0 = goalWeight(plan);
  const [goal, setGoal] = useState(plan.goal);
  const [kg, setKg] = useState(kg0 == null ? "" : num(kg0));
  const [error, setError] = useState<string | null>(null);
  if (Store.needsStage1()) return <Sheet title="Your goal" onClose={onClose}><UpdateNeeded /></Sheet>;
  const save = () => {
    const n = kg.trim() ? Number(kg.replace(",", ".")) : null;
    if (goal.trim() === plan.goal && n === kg0) { onClose(); return; }
    try { Store.changePlan({ kind: "set_goal", payload: { goal: goal.trim(), kg: n } }, from, null); toast("Goal changed"); onClose(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Sheet title="Your goal" onClose={onClose}>
      <label className="label" htmlFor="goal-text">In your own words</label>
      <textarea id="goal-text" className="field" rows={3} maxLength={400} value={goal} data-testid="goal-text" onChange={(e) => setGoal(e.target.value)} />
      <label className="inline"><span>Goal weight<span className="dim">kg, drawn on your weight chart</span></span><NumInput className="field num" value={kg} onChange={setKg} testId="goal-kg" /></label>
      {error && <p className="outcome bad" role="alert">{error}</p>}
      <button className="btn primary wide" onClick={save} data-testid="goal-save">Save goal</button>
    </Sheet>
  );
}

export function CheckInEditor({ checkin, onClose }: { checkin?: PlannedCheckIn; onClose: () => void }) {
  const today = todayDate(), base = Store.basePlan()!, from = base.startsOn > today ? base.startsOn : today;
  const [date, setDate] = useState(checkin?.date || addDays(from, 7));
  const [text, setText] = useState(checkin?.items.join("\n") || "");
  const [id] = useState(() => checkin?.id || "c-" + crypto.randomUUID().slice(0, 8));
  const [error, setError] = useState<string | null>(null);
  if (Store.needsStage1()) return <Sheet title="Check-in" onClose={onClose}><UpdateNeeded /></Sheet>;
  const change = (body: ChangeBody, done: string) => {
    try { Store.changePlan(body, from, null); toast(done); onClose(); } catch (e) { setError((e as Error).message); }
  };
  const save = () => {
    const items = text.split("\n").map((x) => x.trim()).filter(Boolean);
    if (checkin && checkin.date === date && checkin.items.join("\n") === items.join("\n")) { onClose(); return; }
    change({ kind: "set_checkin", payload: { id, date, items } }, checkin ? "Check-in changed" : "Check-in added");
  };
  return (
    <Sheet title={checkin ? "Check-in on " + dayDate(checkin.date) : "Add a check-in"} onClose={onClose}>
      <label className="label" htmlFor="ci-date">Date</label>
      <input id="ci-date" type="date" className="field" value={date} min={base.startsOn} max={base.endsOn} data-testid="ci-date" onChange={(e) => setDate(e.target.value || date)} />
      <label className="label" htmlFor="ci-items">What to check, one per line</label>
      <textarea id="ci-items" className="field" rows={5} value={text} placeholder={"InBody\n2 km row\nBlood pressure"} data-testid="ci-items" onChange={(e) => setText(e.target.value)} />
      {error && <p className="outcome bad" role="alert">{error}</p>}
      <button className="btn primary wide" onClick={save} data-testid="ci-save">{checkin ? "Save check-in" : "Add it"}</button>
      {checkin && <button className="btn danger wide" onClick={() => { if (confirm("Take the check-in on " + dayDate(checkin.date) + " out of your plan? Results you've filled in stay. You can undo this.")) change({ kind: "remove_checkin", payload: { id } }, "Check-in removed"); }}>Remove this check-in</button>}
    </Sheet>
  );
}
