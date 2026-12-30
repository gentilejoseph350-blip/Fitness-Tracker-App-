/* The coach's call at the top of Insights: train, go easy or rest, and why. The rules are in
   lib/call.ts. Nothing changes until you press something, and "I feel fine" is always there. */
import * as Store from "../data/store";
import { todaysCall } from "../data/call";
import { hoursText } from "../lib/checkins";
import type { CallFacts, CallWord } from "../lib/call";
import { ICONS, tie, toast } from "./common";

const WORDS: Record<CallWord, { word: string; icon: () => React.ReactNode }> = {
  train: { word: "Train", icon: ICONS.bolt }, easy: { word: "Go easy", icon: ICONS.leaf }, rest: { word: "Rest", icon: ICONS.moon }, done: { word: "Done for today", icon: ICONS.check },
};
export function CallCard({ today }: { today: string }) {
  const c = todaysCall(today);
  if (!c) return null;
  const { call, facts } = c, w = WORDS[call.word], plan = Store.planOn(today), session = plan?.sessions.find((x) => x.key === Store.suggestion(today)?.key), light = session?.type === "weights" && session.items.length > 0 && !session.ease;
  const lighter = () => { try { Store.adjustSession(session!.key, today, 0, true); toast("Lighter, just for today"); } catch (e) { toast((e as Error).message); } };
  return (
    <section className={"card call is-" + call.word} data-testid="call" aria-label="Coach's call">
      <p className="label">Coach's call</p>
      <h2 className="callword"><span>{w.icon()}</span>{w.word}</h2>
      <p>{tie(call.why)}{call.word === "easy" && session?.ease ? " Today's session is already set lighter." : ""}</p>
      {call.offer && !Store.needsStage1() && <div className="row">
        {facts.said === "rest" ? <button className="btn small" onClick={() => Store.setPrefs({ restOn: null })}>Change my mind</button> : <>
          {call.word === "easy" && light && <button className="btn small" data-testid="call-lighter" onClick={lighter}>Make it lighter</button>}
          {call.word === "rest" && facts.next && !facts.next.bonus && session && <button className="btn small" data-testid="call-rest" onClick={() => Store.setPrefs({ restOn: today })}>Rest today</button>}
          {facts.next && <button className="btn quiet small" data-testid="call-fine" onClick={() => Store.setPrefs({ fineOn: today, restOn: null })}>I feel fine</button>}
        </>}
      </div>}
      <details className="old"><summary>What this goes by</summary>
        <ul className="goesby">{goesBy(facts).map(([name, text]) => <li key={name}><span>{name}</span><span>{tie(text)}</span></li>)}</ul>
        <p className="dim">“Usual” is your own average over the last 4 weeks. This is a suggestion from your data, not medical advice.</p>
      </details>
    </section>
  );
}
function goesBy(f: CallFacts): [string, string][] {
  const row = (v: number | null, u: number | null, say: (n: number) => string) => (v == null ? "no data" : say(v) + (u != null ? ", usual " + say(u) : ", no usual yet"));
  return [
    ["Sleep last night", row(f.sleep, f.sleepUsual, hoursText)], ["Resting heart rate", row(f.hr, f.hrUsual, (n) => Math.round(n) + " bpm")], ["HRV", row(f.hrv, f.hrvUsual, (n) => Math.round(n) + " ms")],
    ["Hard days in a row", String(f.hard)], ...(f.week ? [["Sessions this week", f.week.done + " of " + f.week.target] as [string, string]] : []),
  ];
}
