/* The weekly check-in: what you did, what changed and one suggestion. The rules are in lib/review.ts. */
import { useState } from "react";
import * as Review from "../data/review";
import * as Store from "../data/store";
import { goBack, ICONS, tie, toast } from "../components/common";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { useGarmin } from "../components/Watch";
import { sessionsIn } from "../data/figures";
import { shareHref } from "../data/share";
import { dayDate } from "../lib/dates";
import type { Choice } from "../lib/review";

const Lines = ({ list }: { list: Review.Line[] }) => <div className="list tight">{list.map((l, i) => <a key={i} className="listrow" href={l.href}><span><b>{l.name}</b><span>{tie(l.text.replace(/^./, (c) => c.toUpperCase()))}</span></span></a>)}</div>;

export function ReviewView() {
  useGarmin();
  const [done, setDone] = useState<{ said: string; undo: (() => void) | null } | null>(null), [error, setError] = useState("");
  const week = Review.latestReview(), r = Review.reviewFor(week), a = r.advice;
  const choose = (c: Choice) => { setError(""); try { setDone(Review.carryOut(week, c.do)); } catch (e) { setError((e as Error).message); } };
  const undo = () => { done?.undo?.(); setDone(null); toast("Put back as it was"); };
  return (
    <div className="view">
      <header className="top"><button className="iconbtn" aria-label="Back" onClick={goBack}>{ICONS.back()}</button><div className="grow"><h1>Weekly check-in</h1><p className="dim">{dayDate(week)} to {r.over ? dayDate(r.to) : "today"}</p></div>
        {sessionsIn(week, r.to).length > 0 && <a className="iconbtn" aria-label="Share this week" data-testid="to-share" href={shareHref("week", week)}>{ICONS.share()}</a>}</header>
      {Store.needsStage1() ? <UpdateNeeded /> : <>
        <section><h2>What you did</h2><Lines list={r.did} /></section>
        <section><h2>What changed</h2>{r.changed.length ? <Lines list={r.changed} /> : <p className="dim">Nothing to compare yet. Weigh in, and log a lift you did the week before.</p>}</section>
        {r.sore.length > 0 && <section className="panel" data-testid="sore"><h2>About that pain</h2><Lines list={r.sore} />
          <p>If it's sharp, getting worse or has gone on for more than two weeks, see a physio or your GP. Until then, swap whatever brings it on for something that doesn't.</p>
          <a className="btn wide" href="#/coach/pain">Ask the coach for a swap</a></section>}
        <section className="panel" data-testid="advice">
          {r.chosen ? <><h2>What you chose</h2><p>{r.chosen}.</p>{done?.undo ? <button className="btn wide" onClick={undo}>Undo</button> : <p className="dim">Changes to your plan can be undone on the <a href="#/plan">Plan screen</a>.</p>}</>
            : <><p className="kicker">One suggestion</p><h2>{a.title}</h2><p>{tie(a.why)}</p>
              {a.choices.length > 0 && <div className="list">{a.choices.map((c) => {
                const words = <><span><b>{c.label}</b>{c.note && <span className="dim">{c.note}</span>}</span><span className="chev">{ICONS.right()}</span></>;
                return c.do.what === "go" ? <a key={c.label} className="listrow" href={c.do.href}>{words}</a> : <button key={c.label} className="listrow" data-testid={"choose-" + c.do.what} onClick={() => choose(c)}>{words}</button>;
              })}</div>}
              {error && <p className="outcome bad" role="alert">{error}</p>}</>}
        </section>
        {!r.seen && !a.choices.some((c) => c.do.what === "nothing") && <button className="btn primary wide" data-testid="review-done" onClick={() => { Review.putAway(week); goBack(); }}>Done</button>}
      </>}
    </div>
  );
}
