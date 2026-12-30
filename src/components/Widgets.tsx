/* Widgets.tsx — the look every screen shares. Each area has one colour, used for its cards, icons
   and charts everywhere: blue for training, orange for food, violet for recovery, teal for body.
   Yellow, green, amber and red keep their own meanings (see styles.css), so none of them is an
   area's colour, and nothing is ever said by colour alone. */
import type { ReactNode } from "react";
import { ICONS } from "./common";
import { dayDate, daysBetween } from "../lib/dates";
import { phaseWeeks, programme, type Phase, type Plan, type SessionType } from "../lib/plan";

export type Area = "train" | "food" | "rest" | "body" | "plain";
export type IconName = keyof typeof ICONS;
export const TYPE_ICON: Record<SessionType, IconName> = { weights: "weights", swim: "swim", class: "class", cardio: "cardio" };

export const Chip = ({ icon, big }: { icon: IconName; big?: boolean }) => <span className={"chip" + (big ? " big" : "")}>{ICONS[icon]()}</span>;
/** The top line of a card: what it is, and something on the right. */
export function CardHead({ icon, title, right, more }: { icon: IconName; title: ReactNode; right?: ReactNode; more?: boolean }) {
  return <div className="cardhead"><Chip icon={icon} /><h2>{title}</h2>{right}{more && <span className="chev">{ICONS.right()}</span>}</div>;
}
/** A big box that opens something: it says how that part's going, and the rest is behind the tap.
    `hint` goes where the arrow would. */
interface AreaProps { testId: string; area: Area; icon: IconName; name: string; href?: string; onClick?: () => void; wide?: boolean; hint?: string; children: ReactNode }
export function AreaCard({ testId, area, icon, name, href, onClick, wide, hint, children }: AreaProps) {
  const cls = "card area in-" + area + (wide ? " wide" : ""), inside = <><CardHead icon={icon} title={name} right={hint && <span className="hint">{hint}</span>} more={!hint} />{children}</>;
  return href ? <a className={cls} href={href} data-testid={testId}>{inside}</a> : <button type="button" className={cls} onClick={onClick} data-testid={testId}>{inside}</button>;
}
/** The one number on a box like that, and what it counts. */
/** A card with nothing to show yet: says so in words, and what would put something there. */
export const NoneYet = ({ children }: { children: ReactNode }) => <><b className="noneyet">None yet</b><span className="dim">{children}</span></>;
export const Figure = ({ value, unit }: { value: string; unit?: string }) => <span className="areafig"><b>{value}</b>{unit && <i>{unit}</i>}</span>;
interface FactProps { area: Area; icon: IconName; name: string; value: ReactNode; note?: ReactNode; href?: string; onClick?: () => void; testId?: string }
/** A small box with one number in it. It opens something if there's anywhere to go. */
export function Fact({ area, icon, name, value, note, href, onClick, testId }: FactProps) {
  const inside = <><span className="factname">{ICONS[icon]()}{name}</span><b>{value}</b>{note && <span className="factnote">{note}</span>}</>, cls = "fact in-" + area;
  return href ? <a className={cls} href={href} data-testid={testId}>{inside}</a> : onClick ? <button type="button" className={cls} onClick={onClick} data-testid={testId}>{inside}</button> : <div className={cls} data-testid={testId}>{inside}</div>;
}
/** How far round you are, from 0 to 1. The number goes in the middle. */
export function Ring({ share, children, size = 64, width = 8, label }: { share: number; children?: ReactNode; size?: number; width?: number; label?: string }) {
  const r = (size - width) / 2, round = 2 * Math.PI * r, s = Math.min(1, Math.max(0, share || 0));
  return (
    <span className="ring" style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label}>
      <svg viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size }} aria-hidden="true">
        <circle className="ringbase" cx={size / 2} cy={size / 2} r={r} strokeWidth={width} fill="none" />
        {s > 0 && <circle className="ringfill" cx={size / 2} cy={size / 2} r={r} strokeWidth={width} fill="none" strokeDasharray={`${round * s} ${round}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      {children != null && <span>{children}</span>}
    </span>
  );
}
/** A trend in one small line, with a dot on the latest. The words beside it say what it shows. */
export function Spark({ values, height = 34 }: { values: number[]; height?: number }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1, x = (i: number) => 4 + (i * 92) / (values.length - 1), y = (v: number) => 4 + (1 - (hi === lo ? 0.5 : (v - lo) / span)) * (height - 8);
  return (
    <svg className="spark" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true">
      <polyline points={values.map((v, i) => x(i).toFixed(1) + "," + y(v).toFixed(1)).join(" ")} fill="none" vectorEffect="non-scaling-stroke" />
      <path d={`M${x(values.length - 1)} ${y(values[values.length - 1])}h.01`} vectorEffect="non-scaling-stroke" className="sparkdot" />
    </svg>
  );
}

/** Seven days or so as small bars, the last one brightest. The line across is your usual or your
    target. Days with nothing recorded are left as a gap, never a zero. */
export function MiniBars({ values, line, lit, names, height = 40 }: { values: (number | null)[]; line?: number | null; lit?: boolean[]; names?: string[]; height?: number }) {
  const top = Math.max(1e-9, ...values.map((v) => v || 0), line || 0) * 1.04, pc = (v: number) => Math.max(4, (v / top) * 100) + "%";
  return (
    <span className="minibars" aria-hidden="true">
      <span className="bars" style={{ height }}>{values.map((v, i) => <i key={i} className={(v == null ? "gap" : "") + (i === values.length - 1 ? " last" : "")} style={{ height: v == null ? 3 : pc(v) }} />)}{line != null && line > 0 && <u style={{ bottom: (line / top) * 100 + "%" }} />}</span>
      {names && <span className="barnames">{names.map((n, i) => <span key={i} className={lit?.[i] ? "lit" : ""}>{n}</span>)}</span>}
    </span>
  );
}
/** One figure against your own usual: the mark in the middle is your usual, the dot is today. */
export function Against({ name, value, usual, reach }: { name: string; value: string; usual: number | null; /** [today, how far either side the line goes] */ reach: [number, number] }) {
  const [now, by] = reach, at = usual == null ? null : 50 + Math.max(-1, Math.min(1, (now - usual) / by)) * 46;
  return <span className="against"><span>{name}<b>{value}</b></span>{at != null && <span className="againstline" aria-hidden="true"><i style={{ left: at + "%" }} /></span>}</span>;
}
/** From where you started to where you're heading, with how far you've come. */
export function GoalBar({ share, from, to }: { share: number; from: string; to: string }) {
  return <span className="goalbar"><span className="bar"><i style={{ width: Math.max(share * 100, share > 0 ? 4 : 0) + "%" }} /></span><span className="goalends"><span>{from}</span><span>{to}</span></span></span>;
}
/** Where you are in the programme, in one line. It's the same on Insights, Progress and Plan, and
    each links to one of the others. `words` = just that, where the phases are drawn underneath. */
export function ProgrammeLine({ plan, today, href, words }: { plan: Plan; today: string; href: string; words?: boolean }) {
  const p = programme(plan, today), all = daysBetween(plan.startsOn, plan.endsOn) + 1, at = p.state === "on" ? (daysBetween(plan.startsOn, today) + 0.5) / all : p.state === "after" ? 1 : 0, where = href === "#/plan" ? "your plan" : "your progress";
  return (
    <a className="progline in-train" href={href} data-testid="programme" aria-label={p.text + (p.phase ? ", " + p.phase.name : "") + ". Open " + where + "."}>
      <span className="progtext"><b>{p.text}</b>{p.phase && <span>{p.phase.name}</span>}{ICONS.right()}</span>
      {!words && <span className="proglegs" aria-hidden="true">{plan.phases.map((f) => <i key={f.id} style={{ flexGrow: daysBetween(f.from, f.to) + 1 }} className={f.to < today ? "past" : f.from <= today ? "now" : ""} />)}{p.state === "on" && <u style={{ left: (at * 100).toFixed(2) + "%" }} />}</span>}
    </a>
  );
}

/** The plan's phases along one line, each as long as it lasts, with where you are now. */
export function PhaseTrack({ plan, today, onPick, testId = "track" }: { plan: Plan; today: string; onPick?: (f: Phase) => void; testId?: string }) {
  const all = daysBetween(plan.startsOn, plan.endsOn) + 1, on = today >= plan.startsOn && today <= plan.endsOn, at = on ? (daysBetween(plan.startsOn, today) + 0.5) / all : 0;
  const part = (f: Phase) => (daysBetween(f.from, f.to) + 1) / all;
  return (
    <div className="track in-train" data-testid={testId}>
      <div className="trackbar">
        {plan.phases.map((f) => {
          // The name goes on the longer side of today's marker, so the two never cross.
          const cls = "leg" + (f.to < today ? " past" : f.from <= today ? " now" : ""), gone = cls.endsWith("now") ? (daysBetween(f.from, today) + 0.5) / (daysBetween(f.from, f.to) + 1) : 0, side = !gone ? undefined : gone > 0.5 ? "byleft" : "byright", room = gone ? Math.max(gone, 1 - gone) : 1, name = part(f) * room >= 0.13 ? <span className={side} style={gone ? { maxWidth: "calc(" + (room * 100).toFixed(1) + "% - 5px)" } : undefined}>{f.name}</span> : null, words = f.name + ", " + phaseWeeks(plan, f) + (cls.endsWith("now") ? ", you're here" : "");
          return onPick ? <button type="button" key={f.id} className={cls} style={{ flexGrow: part(f) }} aria-label={words} onClick={() => onPick(f)}>{name}</button> : <span key={f.id} className={cls} style={{ flexGrow: part(f) }} title={words}>{name}</span>;
        })}
        {on && <i className="here" style={{ left: (at * 100).toFixed(2) + "%" }} aria-hidden="true" />}
      </div>
      <div className="trackends"><span>{dayDate(plan.startsOn)}</span>{on && at > 0.24 && at < 0.76 && <b style={{ left: (at * 100).toFixed(2) + "%" }}>Today</b>}<span>{dayDate(plan.endsOn)}</span></div>
    </div>
  );
}
