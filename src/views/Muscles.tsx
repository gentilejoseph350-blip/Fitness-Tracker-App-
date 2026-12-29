/* Which muscles you've trained, week by week: the picture, and the same thing as a list with
   the exercises behind each number. */
import { useState } from "react";
import * as Store from "../data/store";
import { firstDay, musclesIn, periodOf, spanText, stepped } from "../data/figures";
import { goBack, ICONS, useStore } from "../components/common";
import { MuscleMap, muscleWords } from "../components/MuscleMap";
import { isDate, todayDate } from "../lib/dates";
import { LEVELS, levelOf, MUSCLE_IDS, MUSCLES, setsWord, type Muscle } from "../lib/exercises";

export function MusclesView({ arg }: { arg: string }) {
  useStore();
  const today = todayDate(), p = periodOf("week", isDate(arg) && arg < today ? arg : today), first = firstDay(), m = musclesIn(p.from, p.upTo), [picked, setPicked] = useState<Muscle | null>(null);
  const go = (day: string) => location.replace("#/muscles" + (day < today ? "/" + day : ""));
  const order = [...MUSCLE_IDS].sort((a, b) => m.sets[b] - m.sets[a]), counted = new Map<string, number>();
  for (const t of m.blank) counted.set(t, (counted.get(t) || 0) + 1);
  const row = (x: Muscle) => <><b>{MUSCLES[x].name}</b>{MUSCLES[x].where && <span className="dim">{MUSCLES[x].where}</span>}</>;
  return (
    <div className="view">
      <header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button><h1>Muscle map</h1></header>
      <section className="when"><div className="stepline">
        <button className="iconbtn" aria-label="The week before" disabled={!first || p.from <= first} onClick={() => go(stepped(p, -1).from)}>{ICONS.back()}</button>
        <div className="grow center"><h2 data-testid="period">{p.name}</h2><p className="dim">{spanText(p)}</p></div>
        <button className="iconbtn" aria-label="The week after" disabled={p.now} onClick={() => go(stepped(p, 1).from)}>{ICONS.right()}</button>
      </div></section>
      <section className="big"><MuscleMap sets={m.sets} picked={picked} onPick={(x) => setPicked(picked === x ? null : x)} />
        {picked ? <p className="outcome" role="status"><span><b>{MUSCLES[picked].name}</b>: {setsWord(m.sets[picked])}{m.by[picked].length ? ", from " + m.by[picked].map((x) => x.name.toLowerCase()).join(", ") : ""}.</span></p> : <p>{muscleWords(m.sets)}{m.total > 0 && " Tap a muscle to see what counted."}</p>}
      </section>
      <section><h2>Every muscle</h2>
        <div className="list tight">{order.map((x) => (
          <details className="old musclerow" key={x} data-testid={"muscle-" + x} open={picked === x || undefined}><summary><span className="grow">{row(x)}</span><span className="right"><b>{setsWord(m.sets[x])}</b><span className="dim">{LEVELS[levelOf(m.sets[x])]}</span></span></summary>
            {m.by[x].length ? <ul className="goesby">{m.by[x].map((e) => <li key={e.name}><span>{e.name}</span><span>{e.sets === 1 ? "1 set" : e.sets + " sets"}</span></li>)}</ul> : <p className="dim">Nothing logged for this yet.</p>}
          </details>
        ))}</div>
      </section>
      <section><h2>How this is worked out</h2>
        <p className="dim">It's an estimate. Each set you tick off counts once for the muscles an exercise is mainly for, and half for the ones that help. Around 10 sets a week for a muscle is plenty for most people, and even 4 will do you good.</p>
        {counted.size > 0 && <p className="dim">Not counted, because there are no sets to go by: {[...counted].map(([t, n]) => t + (n > 1 ? " (" + n + ")" : "")).join(", ")}. They still trained you.</p>}
        {m.unknown.length > 0 && <p className="dim">Not counted, because the app doesn't know which muscles they work: {m.unknown.join(", ")}.</p>}
        {Store.isPartial() && <p className="dim">Anything older than 3 months appears once there's signal.</p>}
      </section>
    </div>
  );
}
