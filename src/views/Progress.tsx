/* Progress: where you started, where you are now and where you're heading, then a card for each
   part of it. The sections are in Areas.tsx, and one week, month or plan at a time in LookBack.tsx. */
import * as Review from "../data/review";
import * as Store from "../data/store";
import { AreaCards } from "../components/AreaCards";
import { ICONS } from "../components/common";
import { ReviewCard } from "../components/ReviewCard";
import { StoryCard } from "../components/StoryCard";
import { useGarmin } from "../components/Watch";
import { ProgrammeLine } from "../components/Widgets";
import { dayDate, shortDate, todayDate } from "../lib/dates";
import { BLANK } from "../lib/review";
import { FoodArea, RecoveryArea, StrengthArea, TrainingArea } from "./Areas";
import { LookBack } from "./LookBack";

const AREAS: Record<string, () => React.ReactNode> = { training: () => <TrainingArea />, strength: () => <StrengthArea />, recovery: () => <RecoveryArea />, food: () => <FoodArea /> };
export function ProgressView({ arg }: { arg: string }) {
  useGarmin();
  const [k, day = ""] = arg.split("@");
  if (k === "week" || k === "month" || k === "plan") return <LookBack kind={k} day={day} />;
  return AREAS[k] ? AREAS[k]() : <Story />;
}

function Story() {
  const today = todayDate(), plan = Store.planOn(today), due = Review.dueReview();
  return (
    <div className="view story-view">
      <header className="top"><h1>Progress</h1></header>
      {plan && <ProgrammeLine plan={plan} today={today} href="#/plan" words />}
      <StoryCard plan={plan} today={today} />
      <AreaCards today={today} />
      <section><h2>Look back</h2>
        <nav className="hub" aria-label="Look back at">
          <a className="btn" href="#/progress/week" data-testid="look-week">{ICONS.plan()}This week</a>
          <a className="btn" href="#/progress/month" data-testid="look-month">{ICONS.plan()}This month</a>
          <a className="btn" href="#/progress/plan" data-testid="look-plan">{ICONS.flag()}{plan ? "Whole plan" : "Everything"}</a>
        </nav>
      </section>
      {due ? <ReviewCard /> : !Store.needsStage1() && <LastReview />}
      {Store.isPartial() && <p className="dim">Anything older than 3 months appears once there's signal.</p>}
    </div>
  );
}
function LastReview() {
  const r = Review.reviewFor(Review.latestReview());
  if (r.advice.id === BLANK) return null;
  return <div className="list"><a className="listrow" href="#/review" data-testid="to-review"><span><b>Weekly check-in, {dayDate(r.week).split(" ").slice(1).join(" ")} to {r.over ? shortDate(r.to) : "today"}</b><span className="dim">{r.chosen ? r.chosen : r.advice.title}</span></span><span className="chev">{ICONS.right()}</span></a></div>;
}
