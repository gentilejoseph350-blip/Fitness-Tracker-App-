/* What went well this week, and one thing worth knowing. Good news only: see data/wins.ts. */
import { sessionsIn } from "../data/figures";
import { shareHref } from "../data/share";
import { winsOf, type Win } from "../data/wins";
import { whyToday } from "../data/why";
import { addDays, mondayOf, weekday } from "../lib/dates";
import { ICONS, tie } from "./common";

export function WinList({ wins }: { wins: Win[] }) {
  return <ul className="wins">{wins.map((w) => <li key={w.id}><a href={w.href}><span className="tick">{ICONS.check()}</span><span>{tie(w.text)}</span></a></li>)}</ul>;
}
/** Early in the week it's last week's, until this one has got going. */
export function Wins({ today }: { today: string }) {
  const monday = mondayOf(today), before = addDays(monday, -7), now = winsOf(monday), last = winsOf(before), old = now.length < 2 && last.length > now.length && (weekday(today) <= 2 || !now.length), wins = old ? last : now, week = old ? before : monday;
  if (!wins.length) return null;
  return (
    <section data-testid="wins"><div className="split"><h2>{old ? "Last week's wins" : "This week's wins"}</h2>
      {sessionsIn(week, addDays(week, 6)).length > 0 && <a className="more" href={shareHref("week", week)} aria-label={"Share " + (old ? "last" : "this") + " week"}>{ICONS.share()}Share</a>}</div>
      <WinList wins={wins} />
    </section>
  );
}
export function WorthKnowing({ today }: { today: string }) {
  const why = whyToday(today);
  return why && <section className="worth" data-testid="why"><h2>Worth knowing</h2><p>{tie(why.text)}</p></section>;
}
