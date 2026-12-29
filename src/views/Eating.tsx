/* How you've been eating, in plain words: what's going well, what's missing, what it's doing to
   your weight, and why your calorie target is what it is. Opened from the Food tab. */
import { useEffect, useRef } from "react";
import * as Store from "../data/store";
import { lookAt, SPAN, targetNow } from "../data/eating";
import { carryOut, putOff } from "../data/suggest";
import { goBack, ICONS, tie, toast, useStore } from "../components/common";
import { UpdateNeeded } from "../components/UpdateNeeded";
import type { Choice } from "../lib/review";
import type { Point } from "../lib/eating";
import { todayDate } from "../lib/dates";

const n0 = (n: number) => Math.round(n).toLocaleString("en-GB");
function Points({ of, good }: { of: Point[]; good?: boolean }) {
  return <ul className="points">{of.map((p) => <li key={p.id} data-testid={"point-" + p.id}><span className={"tick" + (good ? "" : " todo")} aria-hidden="true">{good && ICONS.check()}</span><div><b>{p.title}</b><p>{tie(p.text)}</p></div></li>)}</ul>;
}

/** The target, the reasons for it, and what to do about it if your weight says something should change. */
function Target({ today, here }: { today: string; here: boolean }) {
  const t = targetNow(today), top = useRef<HTMLElement>(null);
  // After the app has gone back to the top of the page, which it does on every new screen.
  useEffect(() => { const go = here ? requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" })) : 0; return () => cancelAnimationFrame(go); }, [here]);
  if (!t) return null;
  const choose = (c: Choice) => {
    if (c.do.what === "nothing") { putOff("calories", 14); toast("Left as it is"); return; }
    if (c.do.what === "go") { location.hash = c.do.href; return; }
    try { const { said, undo } = carryOut("calories", c.do); toast(said, undo); } catch (e) { toast((e as Error).message); }
  };
  return (
    <section ref={top} className="aim" data-testid="why-target"><h2>Why {t.title}</h2>
      {t.lines.map((l, i) => <p key={i}>{tie(l)}</p>)}
      {t.advice && <div className="panel advice" data-testid="target-advice"><p className="label">One suggestion</p><h2>{t.advice.title}</h2><p>{tie(t.advice.why)}</p>
        <div className="list">{t.advice.choices.map((c) => <button key={c.label} className="listrow" data-testid={"target-" + c.do.what} onClick={() => choose(c)}><span><b>{c.do.what === "nothing" ? "Leave it as it is" : c.label}</b>{c.note && <span className="dim">{c.note}</span>}</span><span className="chev">{ICONS.right()}</span></button>)}</div></div>}
      <p className="dim">The app never suggests less than 1,500 kcal a day. For anything lower, talk to your GP or a dietitian.</p>
    </section>
  );
}

export function EatingView({ arg }: { arg: string }) {
  useStore();
  const today = todayDate();
  const top = <header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button><div className="grow"><h1>How you're eating</h1></div></header>;
  if (Store.needsStage2()) return <div className="view">{top}<UpdateNeeded /></div>;
  const l = lookAt(today);
  return (
    <div className="view eating">
      {top}
      {!l.enough ? <section data-testid="too-little"><h2>Not enough logged yet</h2><p>{l.short}</p><p className="dim">A full day is one with 1,000 kcal or more in it. Today isn't counted, because it isn't finished.</p>{l.care && <p>{tie(l.care)}</p>}<a className="btn" href="#/food">Open Food</a></section> : <>
        <p className="dim">From {l.days} full {l.days === 1 ? "day" : "days"} you logged in the last {SPAN}. Only what you logged is counted.</p>
        <dl className="numbers"><div><dt>Calories a day</dt><dd>{n0(l.kcal)}</dd></div><div><dt>Protein a day</dt><dd>{n0(l.protein)}<i>g</i></dd></div></dl>
        {l.care && <p>{tie(l.care)}</p>}
        {l.good.length > 0 && <section><h2>Going well</h2><Points of={l.good} good /></section>}
        <section><h2>What's missing</h2>{l.missing.length ? <Points of={l.missing} /> : <p>Nothing stands out. Keep doing what you're doing.</p>}</section>
        {l.goal && <section data-testid="eating-goal"><h2>What it means for your goal</h2><p><b>{l.goal.title}.</b> {tie(l.goal.text)}</p></section>}
      </>}
      <Target today={today} here={arg === "target"} />
      <div className="row"><a className="btn" href="#/progress/week">See it day by day</a>{l.enough && <a className="btn quiet" href={"#/coach/" + encodeURIComponent("say:Look at how I've been eating over the last two weeks. What one change would help me most, and how could I make it easy?")}>Ask the coach</a>}</div>
    </div>
  );
}
