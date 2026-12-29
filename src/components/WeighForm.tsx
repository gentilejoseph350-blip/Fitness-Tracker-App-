/* Log your weight. The box keeps your number until the database confirms it (or it's held for
   sending when there's signal). */
import { useEffect, useState } from "react";
import * as Store from "../data/store";
import { useStore } from "./common";
import { NumBox } from "./Mic";
import { relativeDate, todayDate } from "../lib/dates";
import { spokenWeight } from "../lib/spoken";

/** Your last weigh-in, and whether it's still waiting for signal. */
export function LastWeighed() {
  useStore();
  const waits = (day: string) => Store.queue.keyState(Store.bodyweightSaveKey(day))?.state === "waiting", last = Store.bodyweightEntries().find((b) => b.id || waits(b.measuredOn));
  return <p className="dim">{last ? "last: " + last.weight + " kg, " + relativeDate(last.measuredOn, todayDate()) + (waits(last.measuredOn) ? ", waiting to send" : "") : "no weigh-ins yet"}</p>;
}

export function WeighForm() {
  useStore();
  const today = todayDate(), [date, setDate] = useState(today), [text, setText] = useState(""), [submitted, setSubmitted] = useState<string | null>(null);
  const key = Store.bodyweightSaveKey(date), state = Store.queue.keyState(key)?.state;
  useEffect(() => { if (submitted === key && (state === "saved" || state === "waiting")) { setText(""); setSubmitted(null); } }, [submitted, key, state]);
  const busy = submitted === key && (state === "saving" || state === "pending");
  return (
    <form className="weigh" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { Store.logBodyweight(date, text); setSubmitted(key); } }}>
      <input className="field" type="date" value={date} max={today} aria-label="Date" onChange={(e) => setDate(e.target.value || today)} />
      <NumBox className="field num" value={text} onChange={setText} read={spokenWeight} placeholder="kg" ariaLabel="Weight in kg" testId="bodyweight-input" saveKeys={submitted ? [submitted] : []} />
      <button className={"btn" + (text.trim() ? " primary" : "")} data-testid="bodyweight-log" disabled={busy}>{busy ? "Saving…" : "Log"}</button>
    </form>
  );
}
