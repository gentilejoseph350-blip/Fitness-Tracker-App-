/* The top of Progress: where you started, where you are now and where you're heading, drawn along
   the plan. The sums are in lib/goal.ts. */
import { useState } from "react";
import * as Store from "../data/store";
import { journey, weightLine } from "../data/goal";
import type { Point } from "../lib/charts";
import { dayDate, daysBetween, inDays, relativeDate, shortDate, todayDate } from "../lib/dates";
import { comingUp, headingWords, pathOf, type Journey } from "../lib/goal";
import { programme, type Plan } from "../lib/plan";
import { signed } from "../lib/training";
import { ICONS, tie } from "./common";
import { GoalSheet } from "./PlanSheets";
import { WeightSheet } from "./Tiles";
import { Chip, PhaseTrack } from "./Widgets";

const kg = (n: number) => (Math.round(n * 10) / 10).toLocaleString("en-GB") + " kg";

/** Your weight along the plan: solid for what's happened, dashed for where it's going. */
function GoalPath({ points, j, from, to, words }: { points: Point[]; j: Journey; from: string; to: string; words: string }) {
  const p = pathOf(points, j, from, to), last = p.line[p.line.length - 1], first = p.line[0], at = (xy: [number, number]) => ({ left: xy[0] + "%", top: xy[1] + "%" }), pairs = (ps: [number, number][]) => ps.map((q) => q.join(",")).join(" ");
  return (
    <div className="path" role="img" aria-label={"Your weight from " + kg(points[0].value) + " to " + kg(points[points.length - 1].value) + (j.goal != null ? ", with a goal of " + kg(j.goal) : "") + ". " + words} data-testid="goal-path">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {p.line.length > 1 && <polygon className="pathfill" points={pairs([[first[0], 100], ...p.line, [last[0], 100]])} />}
        {p.goal != null && <line className="pathgoal" x1="0" x2="100" y1={p.goal} y2={p.goal} vectorEffect="non-scaling-stroke" />}
        {p.ahead && <line className="pathahead" x1={last[0]} y1={last[1]} x2={p.ahead[0]} y2={p.ahead[1]} vectorEffect="non-scaling-stroke" />}
        {p.line.length > 1 && <polyline className="pathline" points={pairs(p.line)} vectorEffect="non-scaling-stroke" />}
      </svg>
      {p.goal != null && <span className="pathflag" style={{ top: p.goal + "%" }}>{ICONS.flag()}Goal</span>}
      <i className="pathdot" style={at(first)} />
      {p.ahead && <i className="pathdot open" style={at(p.ahead)} />}
      <i className="pathdot now" style={at(last)} />
    </div>
  );
}

export function StoryCard({ plan, today }: { plan: Plan | null; today: string }) {
  const [weighing, setWeighing] = useState(false), [aiming, setAiming] = useState(false), j = journey(today), at = plan && programme(plan, today), before = at?.state === "before", points = weightLine(j, today), words = before ? "Your first weigh-in from " + dayDate(plan!.startsOn) + " is where you start." : headingWords(j, today);
  const moved = j.start && j.now && points.length > 1 ? j.now.kg - j.start.kg : null, old = j.now ? daysBetween(j.now.date, today) : 99, next = plan ? comingUp(plan, today) : [];
  const three: [string, string, string][] = [
    ["Started", before || !j.start ? "–" : kg(j.start.kg), before ? dayDate(plan!.startsOn) : j.start ? dayDate(j.start.date) : "Your first weigh-in"],
    ["Now", j.now ? kg(j.now.kg) : "–", before ? (j.now ? "Before you start" : "Not weighed yet") : !j.now ? "Not weighed yet" : old > 7 ? relativeDate(j.now.date, today) : moved == null ? "Your first weigh-in" : signed(moved, " kg")],
    ["Goal", j.goal == null ? "–" : kg(j.goal), j.goal == null ? "None set yet" : j.there ? "You're there" : j.left != null ? kg(j.left) + " to go" : plan ? "by " + shortDate(plan.endsOn) : ""],
  ];
  return (
    <section className="card in-body story" data-testid="story">
      <div className="cardhead"><Chip icon="goal" /><h2>{plan?.goal || "Your weight so far"}</h2></div>
      <dl className="fromnow">{three.map(([name, value, note]) => <div key={name}><dt>{name === "Goal" && plan ? <button type="button" aria-label="Goal. Change it" data-testid="story-goal" onClick={() => setAiming(true)}>Goal{ICONS.right()}</button> : name}</dt><dd>{value}</dd><dd className="dim">{tie(note)}</dd></div>)}</dl>
      {points.length > 0 && !before && <GoalPath points={points} j={j} from={plan ? plan.startsOn : points[0].date} to={plan && plan.endsOn > today ? plan.endsOn : today} words={words} />}
      {plan && <a className="plainlink" href="#/plan/@phases" aria-label="Your phases, in your plan"><PhaseTrack plan={plan} today={today} testId="story-track" /></a>}
      <p>{tie(words)}</p>
      {next.length > 0 && <ul className="coming">{next.map((n) => <li key={n.what}><a href={n.what === "measure" ? "#/plan/@checkins" : "#/plan/@phases"}><Chip icon={n.what === "measure" ? "ruler" : "flag"} /><span>{n.text}<span className="dim">{tie(dayDate(n.date) + ", " + inDays(n.date, today))}</span></span><span className="chev">{ICONS.right()}</span></a></li>)}</ul>}
      {(old > 7 || !j.start) && !Store.needsUpdate() && <button className="btn wide" data-testid="story-weigh" onClick={() => setWeighing(true)}>Weigh in</button>}
      {weighing && <WeightSheet today={todayDate()} onClose={() => setWeighing(false)} />}
      {aiming && <GoalSheet onClose={() => setAiming(false)} />}
    </section>
  );
}
