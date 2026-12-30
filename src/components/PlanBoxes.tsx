/* PlanBoxes.tsx — the rest of the plan, under the week. What each day asks for, the phases along a
   line, and a box each for your sessions, goal, check-ins and rules. The detail is behind a tap. */
import { useRef, useState } from "react";
import * as Store from "../data/store";
import { journey } from "../data/goal";
import { dayDate, inDays, shortDate } from "../lib/dates";
import { ACCEPT } from "../lib/files";
import { aWeek, goalWeight, phaseOn, programme, type Plan } from "../lib/plan";
import { num } from "../lib/training";
import { ICONS, tie } from "./common";
import { GoalSheet, NewPlanSheet, PhaseSheet, RulesSheet } from "./PlanSheets";
import { AreaCard, Chip, Fact, Figure, GoalBar, PhaseTrack, TYPE_ICON } from "./Widgets";

const n0 = (n: number) => n.toLocaleString("en-GB"), kg = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-GB") + " kg";
const stop = (t: string) => t.replace(/[.\s]+$/, "") + ".";
type Open = "day" | "goal" | "rules" | null;

/** `goal` = open the goal straight away (#/plan/@goal). */
export function PlanBoxes({ plan, when, today, goal }: { plan: Plan; when: string; today: string; goal?: boolean }) {
  const [open, setOpen] = useState<Open>(goal ? "goal" : null), close = () => { setOpen(null); if (goal) location.replace("#/plan"); };
  const over = today > plan.endsOn, now = over ? null : phaseOn(plan, when);
  return (
    <>
      <div className="areas" data-testid="plan-boxes">
        {now && <AreaCard testId="edit-targets" area="plain" icon="check" name="Each day" hint="Change" onClick={() => setOpen("day")} wide>
          <span className="facts"><Fact area="food" icon="flame" name="Calories" value={n0(now.kcal)} /><Fact area="food" icon="food" name="Protein" value={now.protein + " g"} /><Fact area="train" icon="steps" name="Steps" value={n0(now.steps)} /></span>
        </AreaCard>}
        <PhasesBox plan={plan} today={today} />
        <SessionsBox plan={plan} target={now?.target} />
        <GoalBox plan={plan} today={today} onOpen={() => setOpen("goal")} />
        <CheckInsBox plan={plan} today={today} />
        <AreaCard testId="edit-rules" area="plain" icon="rules" name="Rules" onClick={() => setOpen("rules")}>
          {plan.rules.length ? <><Figure value={String(plan.rules.length)} unit={plan.rules.length === 1 ? "rule" : "rules"} /><span className="dim clamp">{plan.rules[0]}</span></> : <><Figure value="–" /><span className="dim">None yet. Add your own</span></>}
        </AreaCard>
        {!over && <NewPlan />}
      </div>
      {open === "day" && now && <PhaseSheet phase={now} onClose={close} />}
      {open === "goal" && <GoalSheet onClose={close} />}
      {open === "rules" && <RulesSheet onClose={close} />}
    </>
  );
}

function PhasesBox({ plan, today }: { plan: Plan; today: string }) {
  const p = programme(plan, today), now = p.phase || (p.state === "before" ? plan.phases[0] : null), next = now && plan.phases[plan.phases.indexOf(now) + 1];
  return (
    <AreaCard testId="to-phases" area="train" icon="flag" name="Phases" href="#/plan/@phases" wide>
      <PhaseTrack plan={plan} today={today} testId="plan-track" />
      {now ? <span className="phasenow"><span><b>{now.name}</b>{p.state === "before" ? " is first" : tie(" until " + dayDate(now.to))}. {stop(now.aim)}</span>{next && <span className="dim">{tie("Then " + next.name + ", from " + dayDate(next.from))}</span>}</span> : <span className="dim">All of them are behind you.</span>}
    </AreaCard>
  );
}
/** How many a week, with an icon for each session you'd do. */
function SessionsBox({ plan, target }: { plan: Plan; target?: number }) {
  const all = plan.sessions, main = all.filter((s) => s.perBlock > 0), shown = main.length ? main : all;
  return (
    <AreaCard testId="to-sessions" area="train" icon="weights" name="Sessions" href="#/plan/@sessions">
      {!all.length ? <><Figure value="–" /><span className="dim">None yet. Add your first</span></> : <>
        {target != null ? <Figure value={aWeek(target)} unit="a week" /> : <Figure value={String(all.length)} unit={all.length === 1 ? "session" : "sessions"} />}
        <span className="kinds" aria-hidden="true">{shown.slice(0, 6).map((s) => <i key={s.key}>{ICONS[TYPE_ICON[s.type]]()}</i>)}</span>
        <span className="dim clamp">{shown.map((s) => s.name).join(", ")}</span></>}
    </AreaCard>
  );
}
function GoalBox({ plan, today, onOpen }: { plan: Plan; today: string; onOpen: () => void }) {
  const j = journey(today), goal = goalWeight(plan), begun = today >= plan.startsOn && j.start && goal != null && Math.abs(j.start.kg - goal) > 0.5;   // the line starts with your first weigh-in from day one
  return (
    <AreaCard testId="edit-goal" area="body" icon="goal" name="Goal" onClick={onOpen}>
      {goal == null ? <span className="goalwords">{plan.goal}</span> : <>
        <Figure value={num(goal)} unit={begun || today > plan.endsOn ? "kg" : "kg by " + shortDate(plan.endsOn)} />
        {begun && <GoalBar share={j.share} from={kg(j.start!.kg)} to={j.there ? "There" : j.left != null ? kg(j.left) + " to go" : ""} />}
        <span className="dim clamp">{plan.goal}</span></>}
    </AreaCard>
  );
}
/** The next day to measure, and a dot for each one: green once it's gone by. */
function CheckInsBox({ plan, today }: { plan: Plan; today: string }) {
  const all = plan.checkins, next = all.find((c) => c.date >= today);
  return (
    <AreaCard testId="to-checkins" area="body" icon="ruler" name="Check-ins" href="#/plan/@checkins">
      {!all.length ? <><Figure value="–" /><span className="dim">Days to measure how you're doing</span></> : <>
        {next ? <Figure value={next.date === today ? "Today" : shortDate(next.date)} unit={next.date === today ? "" : inDays(next.date, today)} /> : <Figure value={String(all.length)} unit="all done" />}
        <span className="dots" aria-hidden="true">{all.slice(0, 12).map((c) => <i key={c.id} className={c.date < today ? "past" : c === next ? "next" : ""} />)}</span>
        <span className="dim clamp">{next ? next.items.join(", ") : "Add another whenever you like"}</span></>}
    </AreaCard>
  );
}
/** A new plan: pick a file and you're looking at it. Nothing's replaced until you say so.
    `first` = it's the next thing to do. */
export function NewPlan({ first }: { first?: boolean }) {
  const input = useRef<HTMLInputElement>(null), [open, setOpen] = useState<{ files?: File[] } | null>(null), changes = Store.planChanges().filter((c) => !c.undoneAt).length;
  return (
    <section className="card area wide in-plain" aria-label="A new plan">
      <div className="cardhead"><Chip icon="upload" /><h2>A new plan</h2></div>
      <p className="dim">A PDF, Word or Excel file, or photos of it. You see it before it replaces this one.</p>
      <div className="row"><button type="button" className={"btn" + (first ? " primary" : "")} data-testid="new-plan-file" onClick={() => input.current?.click()}>Upload a plan</button><button type="button" className="btn" data-testid="new-plan" onClick={() => setOpen({})}>Other ways</button></div>
      {changes > 0 && <a className="btn quiet small lead" href="#/changes" data-testid="plan-changed">{changes === 1 ? "One change" : changes + " changes"} you've made to this plan</a>}
      <input ref={input} type="file" accept={ACCEPT} multiple hidden data-testid="new-plan-input" onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ""; if (files.length) setOpen({ files }); }} />
      {open && <NewPlanSheet files={open.files} onClose={() => setOpen(null)} />}
    </section>
  );
}
