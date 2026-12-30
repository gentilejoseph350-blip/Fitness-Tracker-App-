/* The Plan tab: this week, day by day, then a box for each of the other parts (PlanBoxes.tsx). A
   page of the plan has an @ in its address (#/plan/@phases), so it can't be mixed up with a
   session (#/plan/lower). */
import { useState } from "react";
import * as Store from "../data/store";
import { weekFor } from "../data/week";
import { goBack, ICONS, toast, useStore } from "../components/common";
import { HowToButton } from "../components/HowTo";
import { SwapSheet } from "../components/SwapSheet";
import { PlanUpload } from "../components/PlanUpload";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { CardHead, Chip, Fact, PhaseTrack, ProgrammeLine, TYPE_ICON } from "../components/Widgets";
import { NewPlan, PlanBoxes } from "../components/PlanBoxes";
import { CheckInEditor, MoveSheet, PhaseSheet, SessionSheet } from "../components/PlanSheets";
import { dayDate, inDays, longDate, shortDate, todayDate } from "../lib/dates";
import { aWeek, daysText, oftenText, phaseWeeks, schemeText, stageIndex, type Phase, type Plan, type PlanItem, type PlannedCheckIn } from "../lib/plan";
import { startToSuggest } from "../lib/planRead";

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

interface Now { plan: Plan; when: string }
const n0 = (n: number) => n.toLocaleString("en-GB"), big = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function Overview({ plan, when, goal }: Now & { goal?: boolean }) {
  const today = todayDate(), over = today > plan.endsOn;
  return (
    <div className="view plan">
      <header className="top"><div><h1>Plan</h1><p className="dim">{plan.name}</p></div></header>
      <ProgrammeLine plan={plan} today={today} href="#/progress" words />
      {over ? <section className="card in-train" data-testid="plan-over"><CardHead icon="trophy" title="That's your plan done" /><p>Everything you logged stays. Start the next one when you're ready.</p></section> : <ThisWeek plan={plan} when={when} />}
      {over && <NewPlan first />}
      <PlanBoxes plan={plan} when={when} today={today} goal={goal} />
    </div>
  );
}

/** Monday to Sunday: what you did, and what the days ahead could look like. */
function ThisWeek({ plan, when }: Now) {
  const w = weekFor(plan, when);
  return (
    <section className="card in-train week7" aria-label={w.title}>
      <div className="cardhead"><Chip icon="plan" /><h2>{w.title}</h2>{w.target != null && <p><b>{w.done}</b> of {w.target} sessions</p>}</div>
      <ol className="weeklist">{w.days.map((d) => {
        const s = d.planned, says = d.state === "before" ? "Before your plan" : d.state === "after" ? "After your plan" : d.now ? "Rest today" : "Rest day";
        return (
          <li key={d.date} className={(d.now ? "now" : d.past ? "past" : "") + (d.state === "done" ? " done" : "")} aria-label={longDate(d.date)} data-testid={"day-" + d.date}>
            <span className="weekday">{dayDate(d.date).slice(0, 3)}<i>{Number(d.date.slice(8))}</i></span>
            <span className="grow">
              {d.sessions.map((x) => <a key={x.key} href={x.href}><i className="kind">{ICONS[TYPE_ICON[x.type]]()}</i><b>{x.title}</b></a>)}
              {!d.sessions.length && (s ? <a href={"#/plan/" + s.key}><i className="kind">{ICONS[TYPE_ICON[s.type]]()}</i><span><b>{s.name}</b><span className="dim">{s.moved ? "You moved it here" : d.now ? "Suggested for today" : s.minutes + " min"}</span></span></a> : <span className="none"><i className="kind">{d.state === "rest" && ICONS.moon()}</i>{says}</span>)}
            </span>
            {d.state === "done" ? <span className="tick">{ICONS.check()}</span> : s || d.sessions.length ? <span className="chev">{ICONS.right()}</span> : null}
          </li>
        );
      })}</ol>
      <p className="dim">{w.line && w.line + " "}Swap the days round to suit you.</p>
    </section>
  );
}

/** One page of the plan, with the way back. */
function Sub({ title, says, children }: { title: string; says?: string; children: React.ReactNode }) {
  return <div className="view plan"><header className="top"><a className="iconbtn" aria-label="Back" href="#/plan">{ICONS.back()}</a><div><h1>{title}</h1>{says && <p className="dim">{says}</p>}</div></header>{children}</div>;
}
function Sessions({ plan }: Now) {
  const [adding, setAdding] = useState(false), moves = Store.moves(todayDate());
  return (
    <Sub title="Sessions" says="Tap one to see what's in it.">
      {plan.sessions.length > 0 && <div className="rows in-train">{plan.sessions.map((x) => (
        <a key={x.key} className="rowcard" href={"#/plan/" + x.key} data-testid={"plan-" + x.key}>
          <Chip icon={TYPE_ICON[x.type]} /><span className="grow"><b>{x.name}</b><span className="dim">{x.minutes} min, {oftenText(x.perBlock)}{x.where && ", " + x.where}</span>{moves.filter((m) => m.key === x.key).map((m) => <span className="now-tag" key={m.id}>Moved to {dayDate(m.day)}</span>)}</span><span className="chev">{ICONS.right()}</span>
        </a>
      ))}</div>}
      <button className="btn wide" data-testid="add-session" onClick={() => setAdding(true)}>Add a session</button>
      {adding && <SessionSheet onClose={() => setAdding(false)} />}
    </Sub>
  );
}
/** The phases along their line, then what each one asks for. */
function Phases({ plan }: Now) {
  const today = todayDate(), [open, setOpen] = useState<{ phase?: Phase } | null>(null);
  return (
    <Sub title="Phases" says="Tap one to change it.">
      <PhaseTrack plan={plan} today={today} onPick={(phase) => setOpen({ phase })} testId="phases-track" />
      {plan.phases.map((f) => {
        const past = f.to < today, now = !past && f.from <= today;
        return (
          <button type="button" key={f.id} className={"card in-train phase" + (now ? " now" : past ? " past" : "")} onClick={() => setOpen({ phase: f })} data-testid={"phase-" + f.id}>
            <span className="cardhead"><b className="grow">{f.name}</b>{now ? <span className="now-tag">You're here</span> : <span className="dim">{past ? "Done" : big(inDays(f.from, today))}</span>}</span>
            <span className="dim">{phaseWeeks(plan, f)}, {shortDate(f.from)} to {shortDate(f.to)}. {f.aim.replace(/[.\s]+$/, "")}.</span>
            <span className="facts four"><Fact area="food" icon="flame" name="Calories" value={n0(f.kcal)} /><Fact area="food" icon="food" name="Protein" value={f.protein + " g"} /><Fact area="train" icon="steps" name="Steps" value={n0(f.steps)} /><Fact area="train" icon="weights" name="Sessions" value={aWeek(f.target)} /></span>
          </button>
        );
      })}
      <p className="dim">Calories, protein and steps are for a day, and sessions for a week.</p>
      <button className="btn wide" data-testid="add-phase" onClick={() => setOpen({})}>Add a phase</button>
      {open && <PhaseSheet phase={open.phase} onClose={() => setOpen(null)} />}
    </Sub>
  );
}
function CheckIns({ plan }: Now) {
  const today = todayDate(), [open, setOpen] = useState<{ checkin?: PlannedCheckIn } | null>(null);
  return (
    <Sub title="Check-ins" says="Days to measure how you're doing. They show on Insights when they come round.">
      {plan.checkins.length > 0 && <div className="rows in-body">{plan.checkins.map((c) => (
        <button type="button" key={c.id} className={"rowcard" + (c.date < today ? " past" : "")} data-testid={"checkin-" + c.id} onClick={() => setOpen({ checkin: c })}>
          <span className="leaf"><i>{shortDate(c.date).split(" ")[1]}</i><b>{Number(c.date.slice(8))}</b></span><span className="grow"><b>{c.date < today ? dayDate(c.date) : big(inDays(c.date, today))}</b><span className="dim">{c.items.join(", ")}</span></span><span className="chev">{ICONS.right()}</span>
        </button>
      ))}</div>}
      <button className="btn wide" data-testid="add-checkin" onClick={() => setOpen({})}>Add a check-in</button>
      <a className="btn quiet wide" href="#/body">See what you've measured so far</a>
      {open && <CheckInEditor checkin={open.checkin} onClose={() => setOpen(null)} />}
    </Sub>
  );
}
const Goal = (now: Now) => <Overview {...now} goal />;
const PAGES: Record<string, (now: Now) => React.ReactElement> = { "@sessions": Sessions, "@phases": Phases, "@checkins": CheckIns, "@goal": Goal };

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
    <div className="view plan">
      <header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button><div className="grow"><h1>{x.name}</h1><p className="dim">{x.minutes} min, {oftenText(x.perBlock)}, {daysText(x.days)}{x.where && ", " + x.where}</p></div></header>
      {x.note && <p>{x.note}</p>}
      <div className="row"><button className="btn small" data-testid="edit-session" onClick={() => setEditing(true)}>Edit details</button>
        {todayDate() < plan.endsOn && <button className="btn small" data-testid="move" onClick={() => setMoving(true)}>Put one on a day you choose</button>}</div>
      {moving && <MoveSheet session={x} onClose={() => setMoving(false)} />}
      {editing && <SessionSheet session={x} onClose={() => setEditing(false)} />}
      {(x.items.length > 0 || x.type === "weights") && <section className="card in-train">
        <CardHead icon={TYPE_ICON[x.type]} title="What's in it" />
        {x.items.length > 0 && <><p className="dim">Tap one to swap it or change its sets.</p><div className="list">{x.items.map(row)}</div></>}
        {x.type === "weights" && <button className="btn wide" data-testid="add-exercise" onClick={() => setSwap("add")}>Add an exercise</button>}
      </section>}
      {x.stages?.map((st, n) => (
        <section key={st.name} className={"card in-train phase" + (n === at ? " now" : " faded")}>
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
