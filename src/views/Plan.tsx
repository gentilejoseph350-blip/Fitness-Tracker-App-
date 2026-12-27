import { useState } from "react";
import * as Store from "../data/store";
import { ICONS, NumInput, Sheet, toast, useStore } from "../components/common";
import { SwapSheet } from "../components/SwapSheet";
import { PlanLoader } from "../components/PlanLoader";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { CheckInEditor, GoalSheet, MoveSheet } from "../components/PlanSheets";
import { dayDate, daysBetween, relativeDate, shortDate, todayDate } from "../lib/dates";
import { goalWeight, phaseOn, schemeText, stageIndex, weekOn, type Phase, type PlanItem, type PlannedCheckIn } from "../lib/plan";
import { num } from "../lib/training";

export function PlanView({ id }: { id: string }) {
  useStore();
  const today = todayDate(), base = Store.basePlan();
  if (Store.needsUpdate() || !base) {
    return <div className="view"><header className="top"><h1>Plan</h1></header>{Store.needsUpdate() ? <UpdateNeeded /> : <section className="panel notice"><h2>No plan loaded yet</h2><p>Choose the plan file Claude gave you.</p><PlanLoader /></section>}</div>;
  }
  const when = today < base.startsOn ? base.startsOn : today > base.endsOn ? base.endsOn : today;
  return id ? <SessionPlan id={id} when={when} /> : <Overview when={when} />;
}

function Overview({ when }: { when: string }) {
  const plan = Store.planOn(when)!, today = todayDate();
  const [edit, setEdit] = useState<Phase | null>(null);
  const [goal, setGoal] = useState(false);
  const [checkin, setCheckin] = useState<PlannedCheckIn | "new" | null>(null);
  const kg = goalWeight(plan), moves = Store.moves(today);
  const now = phaseOn(plan, when);
  const changes = Store.planChanges();
  const total = daysBetween(plan.startsOn, plan.endsOn) + 1;
  return (
    <div className="view">
      <header className="top"><div><h1>{plan.name}</h1><p className="dim">Week {weekOn(plan, when)} of {Math.ceil(total / 7)}</p></div></header>
      <section aria-label="Goal"><p className="goal">{plan.goal}</p>
        <div className="split"><p className="dim">{kg ? "Goal weight " + num(kg) + " kg" : "No goal weight set"}</p><button className="btn small" data-testid="edit-goal" onClick={() => setGoal(true)}>Edit goal</button></div>
      </section>

      <section aria-label="Phases">
        <div className="timeline" aria-hidden="true">{plan.phases.map((f) => <span key={f.id} className={f.id === now?.id ? "now" : f.to < when ? "past" : ""} style={{ flexGrow: daysBetween(f.from, f.to) + 1 }} />)}</div>
        <div className="list">{plan.phases.map((f) => (
          <button key={f.id} className={"listrow" + (f.id === now?.id ? " now" : "") + (f.to < when ? " past" : "")} onClick={() => setEdit(f)} data-testid={"phase-" + f.id}>
            <span><b>{f.name}</b><span className="dim">{shortDate(f.from)} to {shortDate(f.to)}. {f.aim}.</span></span>
            <span className="dim right">{f.kcal.toLocaleString("en-GB")} kcal<br />{perFortnight(f)}</span>
          </button>
        ))}</div>
      </section>

      <section><h2>Sessions</h2>
        <div className="list">{plan.sessions.map((x) => (
          <a key={x.key} className="listrow" href={"#/plan/" + x.key} data-testid={"plan-" + x.key}>
            <span><b>{x.name}</b><span className="dim">{x.minutes} min, {x.perBlock ? x.perBlock / 2 + " a week" : "optional"}{x.where && ", " + x.where}</span>{moves.filter((m) => m.key === x.key).map((m) => <span className="now-tag" key={m.id}>Moved to {dayDate(m.day)}</span>)}</span><span className="chev">{ICONS.right()}</span>
          </a>
        ))}</div>
      </section>

      <section data-testid="plan-changes"><h2>Changes you've made</h2>
        {!changes.length && <p className="dim">None yet. Open a session to swap an exercise.</p>}
        <div className="list">{changes.map((c) => (
          <div key={c.id} className={"listrow" + (c.undoneAt ? " past" : "")}>
            <span><b>{c.summary.replace(/ × /g, "\u00a0×\u00a0")}</b><span className="dim">{c.undoneAt ? "Undone" : c.kind === "move_session" ? "Moved " + dayDate(c.from) : c.to ? "Only on " + dayDate(c.from) : "From " + dayDate(c.from)}{c.source === "chat" && ", with the coach"}</span></span>
            {!c.undoneAt && <button className="btn small" onClick={() => { Store.undoChange(c.id); toast("Undone. Past sessions stay as they were."); }}>Undo</button>}
          </div>
        ))}</div>
      </section>

      <section><h2>Check-ins</h2>
        <div className="list">{plan.checkins.map((c) => (
          <button key={c.id} className={"listrow" + (c.date < today ? " past" : "")} data-testid={"checkin-" + c.id} onClick={() => setCheckin(c)}>
            <span><b>{relativeDate(c.date, today)}</b><span className="dim">{c.items.join(", ")}</span></span><span className="chev">{ICONS.right()}</span>
          </button>
        ))}</div>
        <button className="btn wide" data-testid="add-checkin" onClick={() => setCheckin("new")}>Add a check-in</button>
      </section>
      <section><h2>Rules</h2><ul className="rules">{plan.rules.map((r) => <li key={r}>{r}</li>)}</ul></section>
      {goal && <GoalSheet onClose={() => setGoal(false)} />}
      {checkin && <CheckInEditor checkin={checkin === "new" ? undefined : checkin} onClose={() => setCheckin(null)} />}
      {edit && <PhaseSheet phase={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function perFortnight(f: Phase): string {
  const days = daysBetween(f.from, f.to) + 1;
  return days < 14 ? Math.round(f.target * days / 14) + " sessions" : f.target + " a fortnight";
}

function PhaseSheet({ phase, onClose }: { phase: Phase; onClose: () => void }) {
  const today = todayDate();
  const F = [["kcal", "Calories"], ["protein", "Protein (g)"], ["steps", "Steps"], ["target", "Sessions a fortnight"], ["floor", "Minimum sessions"]] as const;
  const [t, setT] = useState<Record<string, string>>(() => Object.fromEntries(F.map(([k]) => [k, String(phase[k])])));
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const fields: Record<string, number> = {};
    for (const [k] of F) { const n = Number(t[k].replace(/[,\s]/g, "")); if (t[k].trim() === "" || n !== phase[k]) fields[k] = t[k].trim() === "" ? NaN : n; }
    if (!Object.keys(fields).length) { onClose(); return; }
    const from = Store.basePlan()!.startsOn > today ? Store.basePlan()!.startsOn : today;
    try { Store.changePlan({ kind: "set_phase", payload: { phase: phase.id, fields } }, from, null); toast("Targets changed. Undo it any time below."); onClose(); }
    catch (e) { setError((e as Error).message); }
  };
  return (
    <Sheet title={phase.name} onClose={onClose}>
      <p className="dim">{dayDate(phase.from)} to {dayDate(phase.to)}. {phase.aim}.</p>
      {F.map(([k, name]) => <label className="inline" key={k}><span>{name}</span><NumInput className="field num" decimal={false} value={t[k]} onChange={(v) => setT({ ...t, [k]: v })} testId={"phase-" + k} /></label>)}
      {error && <p className="outcome bad" role="alert">{error}</p>}
      <button className="btn primary wide" onClick={save} disabled={phase.to < today}>{phase.to < today ? "This phase is over" : "Save targets"}</button>
    </Sheet>
  );
}

function SessionPlan({ id, when }: { id: string; when: string }) {
  const [moving, setMoving] = useState(false);
  const [swap, setSwap] = useState<PlanItem | "add" | null>(null);
  const plan = Store.planOn(when)!, x = plan.sessions.find((y) => y.key === id);
  if (!x) return <div className="view"><p>That session isn't in your plan. <a href="#/plan">Back to the plan</a></p></div>;
  const at = stageIndex(plan, x, when);
  const row = (i: PlanItem) => (
    <button key={i.id} className="listrow" onClick={() => setSwap(i)} data-testid={"swap-" + i.id} aria-label={"Swap or change " + i.name}>
      <span><b>{i.name}</b><span className="dim">{schemeText(i)}{i.note && ". " + i.note}</span></span><span className="chev">{ICONS.swap()}</span>
    </button>
  );
  const stage = (n: number) => {
    const body = { kind: "set_stage" as const, payload: { session: x.key, stage: n } };
    try { Store.changePlan(body, when, null); toast("Stage changed. You can undo it in Plan."); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="view">
      <header className="top"><a className="iconbtn" aria-label="Back" href="#/plan">{ICONS.back()}</a><div className="grow"><h1>{x.name}</h1><p className="dim">{x.minutes} min{x.where && ", " + x.where}</p></div></header>
      {x.note && <p>{x.note}</p>}
      {todayDate() < plan.endsOn && <button className="btn small" data-testid="move" onClick={() => setMoving(true)}>Put one on a day you choose</button>}
      {moving && <MoveSheet session={x} onClose={() => setMoving(false)} />}
      {x.items.length > 0 && <p className="dim">Tap an exercise to swap it or change its sets.</p>}
      {(x.items.length > 0 || x.type === "weights") && <div className="list">{x.items.map(row)}</div>}
      {x.type === "weights" && <button className="btn wide" onClick={() => setSwap("add")}>Add an exercise</button>}
      {x.stages?.map((st, n) => (
        <section key={st.name} className={n === at ? "" : "faded"}>
          <div className="split"><h2>{st.name}</h2>{n === at ? <p className="now-tag">You're here</p> : <button className="btn small" onClick={() => stage(n)}>Move here</button>}</div>
          <p className="dim">Weeks {st.from} to {st.to}.{st.note && " " + st.note}{st.moveOn && " Move on when you can: " + st.moveOn.charAt(0).toLowerCase() + st.moveOn.slice(1) + "."}</p>
          <div className="list">{st.items.map(row)}</div>
        </section>
      ))}
      {!x.items.length && !x.stages && x.type !== "weights" && <p className="dim">Nothing to set here. Log the time and how it felt.</p>}
      {swap && <SwapSheet session={x.key} item={swap === "add" ? undefined : swap} add={swap === "add"} onClose={() => setSwap(null)} />}
    </div>
  );
}
