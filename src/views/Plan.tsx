/* The Plan tab: this week, day by day, and everything else one tap away. A page of the plan has
   an @ in its address (#/plan/@phases), so it can't be mixed up with a session (#/plan/lower). */
import { useState } from "react";
import * as Store from "../data/store";
import { weekSoFar } from "../data/call";
import { sessionsIn } from "../data/figures";
import { goBack, ICONS, toast, useStore } from "../components/common";
import { HowToButton } from "../components/HowTo";
import { SwapSheet } from "../components/SwapSheet";
import { PlanUpload } from "../components/PlanUpload";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { CheckInEditor, GoalSheet, MoveSheet, NewPlanSheet, PhaseSheet, RulesSheet, SessionSheet } from "../components/PlanSheets";
import { weekLine } from "../lib/call";
import { addDays, dayDate, daysBetween, longDate, mondayOf, relativeDate, shortDate, todayDate } from "../lib/dates";
import { aWeek, daysText, goalWeight, oftenText, phaseOn, schemeText, stageIndex, weekOf, weekOn, type Phase, type Plan, type PlanItem, type PlannedCheckIn } from "../lib/plan";
import { startToSuggest } from "../lib/planRead";
import { num } from "../lib/training";

export function PlanView({ id }: { id: string }) {
  useStore();
  const now = Store.currentPlan();
  if (Store.needsUpdate() || !now) return <div className="view"><header className="top"><h1>Plan</h1></header>{Store.needsUpdate() ? <UpdateNeeded /> : <NoPlan />}</div>;
  const Page = PAGES[id];
  return Page ? <Page {...now} /> : id && !id.startsWith("@") ? <SessionPlan id={id} {...now} /> : <Overview {...now} />;
}
export function NoPlan() {
  return (
    <section className="panel notice"><h2>You don't have a plan yet</h2>
      <p>Upload one you already have, or build one with the coach. You can log sessions and food without one.</p>
      <PlanUpload suggest={startToSuggest(todayDate(), Store.prefs().startedOn, null)} /><a className="btn wide" href="#/coach/plan" data-testid="plan-with-coach">Build one with the coach</a>
    </section>
  );
}

type Open = { k: "phase"; phase?: Phase } | { k: "checkin"; checkin?: PlannedCheckIn } | { k: "goal" | "session" | "rules" | "plan" } | null;
interface Now { plan: Plan; when: string }
const n0 = (n: number) => n.toLocaleString("en-GB");

function Overview({ plan, when }: Now) {
  const today = todayDate(), [open, setOpen] = useState<Open>(null), close = () => setOpen(null);
  const now = phaseOn(plan, when), kg = goalWeight(plan), next = plan.checkins.find((c) => c.date >= today), over = today > plan.endsOn;
  const row = (id: string, name: string, text: string) => <a className="listrow" key={id} href={"#/plan/@" + id} data-testid={"to-" + id}><span><b>{name}</b><span className="dim">{text}</span></span><span className="chev">{ICONS.right()}</span></a>;
  return (
    <div className="view">
      <header className="top"><div><h1>Plan</h1><p className="dim">{plan.name}. {over ? "Finished " + relativeDate(plan.endsOn, today) : today < plan.startsOn ? "Starts " + dayDate(plan.startsOn) : "Week " + weekOn(plan, when) + " of " + weekOn(plan, plan.endsOn)}</p></div></header>
      {over ? <section className="panel"><h2>That's your plan done</h2><p>Everything you logged stays. Build the next one when you're ready.</p><button className="btn primary wide" onClick={() => setOpen({ k: "plan" })}>Start a new plan</button></section> : <ThisWeek plan={plan} when={when} />}
      {now && !over && <section aria-label="Each day"><div className="split"><h2>Each day</h2><button className="btn small" data-testid="edit-targets" onClick={() => setOpen({ k: "phase", phase: now })}>Change</button></div>
        <dl className="numbers"><div><dt>calories</dt><dd>{n0(now.kcal)}</dd></div><div><dt>protein</dt><dd>{now.protein} <i>g</i></dd></div><div><dt>steps</dt><dd>{n0(now.steps)}</dd></div></dl>
        <p className="dim">{now.name}, until {dayDate(now.to)}. {now.aim}.</p>
      </section>}
      <nav className="list" aria-label="The rest of your plan">
        {row("sessions", "Sessions", plan.sessions.length ? plan.sessions.map((x) => x.name).join(", ") : "None yet")}
        {row("phases", "Phases", plan.phases.map((f) => f.name).join(", "))}
        <button className="listrow" data-testid="edit-goal" onClick={() => setOpen({ k: "goal" })}><span><b>Goal</b><span className="dim">{plan.goal}{kg && !plan.goal.includes(num(kg)) ? " Goal weight " + num(kg) + " kg." : ""}</span></span><span className="chev">{ICONS.right()}</span></button>
        {row("checkins", "Check-ins", next ? "Next one " + relativeDate(next.date, today) : plan.checkins.length ? "All done" : "None yet")}
        <button className="listrow" data-testid="edit-rules" onClick={() => setOpen({ k: "rules" })}><span><b>Rules</b><span className="dim">{plan.rules[0] ? plan.rules[0] + (plan.rules.length > 1 ? " And " + (plan.rules.length - 1) + " more." : "") : "None yet"}</span></span><span className="chev">{ICONS.right()}</span></button>
        <button className="listrow" data-testid="new-plan" onClick={() => setOpen({ k: "plan" })}><span><b>Start a new plan</b><span className="dim">With the coach, or from a file</span></span><span className="chev">{ICONS.right()}</span></button>
      </nav>
      <p className="dim">Changes you've made are in <a href="#/changes">Settings</a>, where you can undo them.</p>
      {open?.k === "goal" && <GoalSheet onClose={close} />}
      {open?.k === "rules" && <RulesSheet onClose={close} />}
      {open?.k === "plan" && <NewPlanSheet onClose={close} />}
      {open?.k === "phase" && <PhaseSheet phase={open.phase} onClose={close} />}
    </div>
  );
}

/** Monday to Sunday: what you did, and what the days ahead could look like. */
function ThisWeek({ plan, when }: Now) {
  const today = todayDate(), from = mondayOf(when), w = weekOf(plan, when)!, soFar = weekSoFar(when), done = sessionsIn(from, addDays(from, 6)), ahead = new Map(Store.daysAhead(when).map((d) => [d.date, d]));
  const name = (key: string) => plan.sessions.find((x) => x.key === key), left = daysBetween(today, w.to) + (done.some((x) => x.date === today) ? 0 : 1);
  return (
    <section aria-label="This week"><div className="split"><h2>{when === today ? "This week" : "Your first week"}</h2><p><b>{soFar?.done || 0}</b> of {w.target} sessions</p></div>
      <ol className="weeklist">{Array.from({ length: 7 }, (_, i) => {
        const d = addDays(from, i), mine = done.filter((x) => x.date === d), next = ahead.get(d), s = next?.key ? name(next.key) : undefined, now = d === today;
        const day = <span className="weekday">{dayDate(d).slice(0, 3)}<i>{Number(d.slice(8))}</i></span>;
        const inside = d >= plan.startsOn && d <= plan.endsOn;
        return (
          <li key={d} className={(now ? "now" : d < today ? "past" : "") + (mine.length ? " done" : "")} aria-label={longDate(d)} data-testid={"day-" + d}>{day}
            <span className="grow">
              {mine.map((x) => <a key={x.key} href={"#/session/" + encodeURIComponent(x.sessionKey!)}><b>{x.title}</b></a>)}
              {!mine.length && (s ? <a href={"#/plan/" + s.key}><b>{s.name}</b><span className="dim">{next!.moved ? "You moved it here" : now ? "Suggested for today" : s.minutes + " min"}</span></a> : <span className="dim">{!inside ? "Not in your plan" : d < today || !now ? "Rest day" : "Rest today"}</span>)}
            </span>
            {mine.length ? <span className="tick">{ICONS.check()}</span> : s ? <span className="chev">{ICONS.right()}</span> : null}
          </li>
        );
      })}</ol>
      <p className="dim">{when === today ? weekLine(soFar?.done || 0, w, left) + " " : ""}The days ahead are only a guide, so swap them round to suit you.</p>
    </section>
  );
}

/** One page of the plan, with the way back. */
function Sub({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="view"><header className="top"><a className="iconbtn" aria-label="Back" href="#/plan">{ICONS.back()}</a><h1>{title}</h1></header>{children}</div>;
}
function Sessions({ plan }: Now) {
  const [adding, setAdding] = useState(false), moves = Store.moves(todayDate());
  return (
    <Sub title="Sessions"><section>
      <div className="list">{plan.sessions.map((x) => (
        <a key={x.key} className="listrow" href={"#/plan/" + x.key} data-testid={"plan-" + x.key}>
          <span><b>{x.name}</b><span className="dim">{x.minutes} min, {oftenText(x.perBlock)}{x.where && ", " + x.where}</span>{moves.filter((m) => m.key === x.key).map((m) => <span className="now-tag" key={m.id}>Moved to {dayDate(m.day)}</span>)}</span><span className="chev">{ICONS.right()}</span>
        </a>
      ))}</div>
      <button className="btn quiet small lead" data-testid="add-session" onClick={() => setAdding(true)}>Add a session</button>
      {adding && <SessionSheet onClose={() => setAdding(false)} />}
    </section></Sub>
  );
}
function Phases({ plan, when }: Now) {
  const [open, setOpen] = useState<{ phase?: Phase } | null>(null), now = phaseOn(plan, when);
  return (
    <Sub title="Phases"><section>
      <div className="timeline" aria-hidden="true">{plan.phases.map((f) => <span key={f.id} className={f.id === now?.id ? "now" : f.to < when ? "past" : ""} style={{ flexGrow: daysBetween(f.from, f.to) + 1 }} />)}</div>
      <div className="list">{plan.phases.map((f) => (
        <button key={f.id} className={"listrow" + (f.id === now?.id ? " now" : "") + (f.to < when ? " past" : "")} onClick={() => setOpen({ phase: f })} data-testid={"phase-" + f.id}>
          <span><b>{f.name}</b><span className="dim">{shortDate(f.from)} to {shortDate(f.to)}. {f.aim}.</span></span>
          <span className="dim right">{n0(f.kcal)} kcal<br />{aWeek(f.target)} a week</span>
        </button>
      ))}</div>
      <button className="btn quiet small lead" data-testid="add-phase" onClick={() => setOpen({})}>Add a phase</button>
      {open && <PhaseSheet phase={open.phase} onClose={() => setOpen(null)} />}
    </section></Sub>
  );
}
function CheckIns({ plan }: Now) {
  const today = todayDate(), [open, setOpen] = useState<{ checkin?: PlannedCheckIn } | null>(null);
  return (
    <Sub title="Check-ins"><section>
      <p className="dim">Days to measure how you're doing. They show on Today when they come round.</p>
      <div className="list">{plan.checkins.map((c) => (
        <button key={c.id} className={"listrow" + (c.date < today ? " past" : "")} data-testid={"checkin-" + c.id} onClick={() => setOpen({ checkin: c })}>
          <span><b>{relativeDate(c.date, today)}</b><span className="dim">{c.items.join(", ")}</span></span><span className="chev">{ICONS.right()}</span>
        </button>
      ))}</div>
      <button className="btn quiet small lead" data-testid="add-checkin" onClick={() => setOpen({})}>Add a check-in</button>
      {open && <CheckInEditor checkin={open.checkin} onClose={() => setOpen(null)} />}
    </section></Sub>
  );
}
const PAGES: Record<string, (now: Now) => React.ReactElement> = { "@sessions": Sessions, "@phases": Phases, "@checkins": CheckIns };

function SessionPlan({ id, plan, when }: { id: string; plan: Plan; when: string }) {
  const [moving, setMoving] = useState(false), [editing, setEditing] = useState(false);
  const [swap, setSwap] = useState<PlanItem | "add" | null>(null);
  const x = plan.sessions.find((y) => y.key === id);
  if (!x) return <div className="view"><p>That session isn't in your plan. <a href="#/plan">Back to the plan</a></p></div>;
  const at = stageIndex(plan, x, when);
  const row = (i: PlanItem) => (
    <div key={i.id} className="planrow"><button className="listrow" onClick={() => setSwap(i)} data-testid={"swap-" + i.id} aria-label={"Swap or change " + i.name}>
      <span><b>{i.name}</b><span className="dim">{schemeText(i)}{i.note && ". " + i.note}</span></span><span className="chev">{ICONS.swap()}</span>
    </button><HowToButton name={i.name} small /></div>
  );
  const stage = (n: number) => {
    const body = { kind: "set_stage" as const, payload: { session: x.key, stage: n } };
    try { const c = Store.changePlan(body, todayDate(), null); toast("Stage changed", () => Store.undoChange(c)); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="view">
      <header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button><div className="grow"><h1>{x.name}</h1><p className="dim">{x.minutes} min, {oftenText(x.perBlock)}, {daysText(x.days)}{x.where && ", " + x.where}</p></div></header>
      {x.note && <p>{x.note}</p>}
      <div className="row"><button className="btn small" data-testid="edit-session" onClick={() => setEditing(true)}>Edit details</button>
        {todayDate() < plan.endsOn && <button className="btn small" data-testid="move" onClick={() => setMoving(true)}>Put one on a day you choose</button>}</div>
      {moving && <MoveSheet session={x} onClose={() => setMoving(false)} />}
      {editing && <SessionSheet session={x} onClose={() => setEditing(false)} />}
      {x.items.length > 0 && <p className="dim">Tap an exercise to swap it or change its sets.</p>}
      {(x.items.length > 0 || x.type === "weights") && <div className="list">{x.items.map(row)}</div>}
      {x.type === "weights" && <button className="btn wide" data-testid="add-exercise" onClick={() => setSwap("add")}>Add an exercise</button>}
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
