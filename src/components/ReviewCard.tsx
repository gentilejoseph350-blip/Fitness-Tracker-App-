/* The weekly check-in, in short: on Today from Sunday to Wednesday, until you've dealt with it. */
import * as Review from "../data/review";
import { tie } from "./common";

export function ReviewCard() {
  const week = Review.dueReview();
  if (!week) return null;
  const r = Review.reviewFor(week);
  return (
    <section className="panel" data-testid="review-card"><h2>{r.over ? "Last week" : "Your week"}</h2>
      <p>{tie([r.did[0], ...r.changed.slice(0, 1)].map((l) => l.name + ": " + l.text + ".").join(" "))}</p>
      {r.sore.length > 0 && <p>{r.sore[0].text}.</p>}
      <p>Suggestion: <b>{r.advice.title.replace(/^./, (c) => c.toLowerCase())}</b>.</p>
      <div className="row"><a className="btn primary" href="#/review" data-testid="open-review">Open your check-in</a><button className="btn" onClick={() => Review.putAway(week)}>Close</button></div>
    </section>
  );
}
