/* What your own logs and watch say about today and this week, put together. The rules are in
   lib/insight.ts: it's worked out on your phone, costs nothing, and changes as you log. */
import { insightsNow } from "../data/insight";
import { dayDate } from "../lib/dates";
import type { Insight } from "../lib/insight";
import { ICONS, tie } from "./common";
import { CardHead, Chip, MiniBars, type IconName } from "./Widgets";

const ICON: Record<Insight["area"], IconName> = { train: "weights", food: "food", rest: "moon", body: "scale" };
function Point({ when, is }: { when: string; is: Insight }) {
  const b = is.bars;
  return (
    <a className={"insight in-" + is.area} href={is.href} data-testid={"insight-" + (when === "Today" ? "day" : "week")} data-rule={is.id}>
      <span className="insighthead"><Chip icon={ICON[is.area]} /><span><i>{when}</i><b>{is.title}</b></span>{ICONS.right()}</span>
      <span className="insighttext">{tie(is.text)}</span>
      {b && <span role="img" aria-label={b.say + ". " + (b.line != null ? "The line is your usual. " : "") + "Days you trained are marked."}><MiniBars values={b.values} line={b.line} lit={b.lit} names={b.days.map((d) => dayDate(d)[0])} height={48} /><span className="barkey" aria-hidden="true">Hours of sleep{b.line != null ? ". Line: your usual" : ""}{b.lit.some(Boolean) ? ". Marked: days you trained" : ""}</span></span>}
    </a>
  );
}
export function InsightCard({ today }: { today: string }) {
  const { day, week } = insightsNow(today);
  if (!day && !week) return null;
  return (
    <section className="card in-plain" data-testid="insight" aria-label="Your day and week">
      <CardHead icon="bulb" title="Your day and week" />
      {day && <Point when="Today" is={day} />}
      {week && <Point when="This week" is={week} />}
    </section>
  );
}
