/* WeekBoxes.tsx — the week as a box for each day, showing what you did or what's planned, and an
   eighth with how the week's going. */
import * as Store from "../data/store";
import { weekFor, type PlanDay } from "../data/week";
import { dayDate, longDate, todayDate } from "../lib/dates";
import type { Plan } from "../lib/plan";
import { ICONS } from "./common";
import { CardHead, Ring, TYPE_ICON } from "./Widgets";

const SAYS: Record<PlanDay["state"], string> = { done: "done", open: "started", planned: "planned", rest: "Rest", before: "", after: "", free: "" };
/** Short enough for a small box: "CrossFit conditioning" is just "CrossFit". */
const brief = (name: string) => { const w = name.split(" "); return w.length > 1 && w[w.length - 1].length > 10 ? w.slice(0, -1).join(" ") : name; };
function DayBox({ d }: { d: PlanDay }) {
  const first = d.sessions[0], type = first?.type || d.planned?.type, title = first?.title || d.planned?.name || (d.state === "rest" ? "Rest" : ""), more = d.sessions.length - 1;
  const inside = <>
    <span className="boxday">{dayDate(d.date).slice(0, 3)}<b>{Number(d.date.slice(8))}</b></span>
    <span className="boxicon">{type ? ICONS[TYPE_ICON[type]]() : d.state === "rest" ? ICONS.moon() : null}{d.state === "done" && <i className="tick">{ICONS.check()}</i>}</span>
    <span className="boxname">{brief(title)}{more > 0 && <i>+{more}</i>}</span>
  </>;
  const cls = "daybox is-" + d.state + (d.now ? " now" : "") + (d.past ? " past" : ""), href = d.sessions.length > 1 ? "#/history" : first ? first.href : d.planned ? "#/plan/" + d.planned.key : undefined;
  const words = longDate(d.date) + (d.now ? ", today" : "") + ": " + (d.sessions.length ? d.sessions.map((s) => s.title).join(" and ") + ", " + SAYS[d.state] : d.planned ? d.planned.name + ", planned" : SAYS[d.state] || "nothing yet");
  return href ? <a className={cls} href={href} aria-label={words} data-testid={"box-" + d.date}>{inside}</a> : <span className={cls} role="img" aria-label={words} data-testid={"box-" + d.date}>{inside}</span>;
}
export function WeekBoxes({ plan, when, more }: { plan: Plan | null; when: string; /** Where the heading goes. */ more?: string }) {
  const w = weekFor(plan, when), share = w.target ? w.done / w.target : w.done ? 1 : 0;
  if (!plan && !w.done && !w.days.some((d) => d.sessions.length)) return null;
  const head = <CardHead icon="plan" title={w.title} more={!!more} />;
  return (
    <section className="card in-train weekcard" aria-label={w.title} data-testid="week">
      {more ? <a className="plainlink" href={more}>{head}</a> : head}
      <div className="dayboxes">{w.days.map((d) => <DayBox key={d.date} d={d} />)}
        <a className="daybox total" href={"#/progress/week@" + w.from} aria-label={w.done + (w.target ? " of " + w.target : "") + " sessions this week. Open the week."} data-testid="week-total"><Ring share={share} size={52} width={6}><b>{w.done}{w.target ? <i>/{w.target}</i> : null}</b></Ring><span className="boxname">{w.target === 1 || (!w.target && w.done === 1) ? "session" : "sessions"}</span></a></div>
      {w.line && <p className="dim">{w.line}</p>}
    </section>
  );
}
/** The same, for whichever plan you're on. Nothing when there's neither a plan nor a session. */
export function ThisWeek({ more }: { more?: string }) {
  const now = Store.currentPlan();
  return <WeekBoxes plan={now?.plan || null} when={now?.when || todayDate()} more={more} />;
}
