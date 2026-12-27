import { useEffect, useState } from "react";
import * as Store from "../data/store";
import { ICONS, NumInput, Sheet, useStore } from "../components/common";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { PlanLoader } from "../components/PlanLoader";
import { addDays, dayDate, daysBetween, longDate, relativeDate, todayDate } from "../lib/dates";
import { blockOn, phaseOn, schemeText, snapshotOf, weekOn, type Block, type Phase, type Plan } from "../lib/plan";
import { span, weekAverage, type Done } from "../lib/training";

export function openSession(planKey: string, date: string) { location.hash = "#/session/" + encodeURIComponent(Store.sessionKeyFor(planKey, date)); }

export function TodayView() {
  useStore();
  const today = todayDate();
  const base = Store.basePlan(), plan = Store.planOn(today);
  const phase = plan && phaseOn(plan, today);
  const block = plan && blockOn(plan, today);
  return (
    <div className="view">
      <header className="top">
        <div><p className="wordmark">FAT2FIT</p><p className="dim">{longDate(today)}</p></div>
        <a className="iconbtn" href="#/settings" aria-label="Settings">{ICONS.settings()}</a>
      </header>
      {Store.needsUpdate() ? <UpdateNeeded /> : !base ? (
        <section className="panel notice"><h2>Load your training plan</h2><p>Choose the plan file Claude gave you. It's kept in your private database, not in the app's public code.</p><PlanLoader /></section>
      ) : null}
      {plan && <TodaySession plan={plan} today={today} phase={phase} />}
      {plan && block && <BlockStrip block={block} done={Store.finished()} today={today} />}
      <Weight phase={phase} />
      {phase && <section className="targets" aria-label="Daily targets">
        <div><b>{phase.kcal.toLocaleString("en-GB")}</b><span>kcal{phase.kcalNote ? ", " + phase.kcalNote : ""}</span></div>
        <div><b>{phase.protein} g</b><span>protein</span></div>
        <div><b>{phase.steps.toLocaleString("en-GB")}</b><span>steps</span></div>
      </section>}
      {plan && <CheckIn plan={plan} today={today} />}
    </div>
  );
}

function TodaySession({ plan, today, phase }: { plan: Plan; today: string; phase: Phase | null | undefined }) {
  const [picking, setPicking] = useState(false);
  const suggestion = Store.suggestion(today);
  const mine = Store.workoutsNewestFirst().filter((w) => w.date === today && !w.legacy && w.snapshot && Store.hasContent(w));
  const open = mine.find((w) => !w.completed);
  const finished = mine.filter((w) => w.completed);
  const session = plan.sessions.find((s) => s.key === (open ? open.snapshot!.key : suggestion?.key));
  const snap = open ? open.snapshot : session && snapshotOf(plan, session.key, today);

  return (
    <section className="hero">
      <p className="kicker">{phase ? phase.name + ", week " + weekOn(plan, today) : today < plan.startsOn ? "Starts " + dayDate(plan.startsOn) : "Plan finished"}</p>
      {finished.map((w) => (
        <a key={w.key} className="donerow" href={"#/session/" + encodeURIComponent(w.sessionKey!)}><span className="tick">{ICONS.check()}</span>{w.title} done{w.minutes && ", " + w.minutes + " min"}</a>
      ))}
      <h1>{session ? session.name : finished.length ? "Done for today" : suggestion ? "Rest day" : "Pick a session"}</h1>
      {snap && snap.items.length > 0 && (
        <ul className="preview">{snap.items.slice(0, 4).map((i) => <li key={i.id}><span>{i.name}</span><span>{schemeText(i)}</span></li>)}
          {snap.items.length > 4 && <li className="dim">and {snap.items.length - 4} more</li>}</ul>
      )}
      <p className="why">{open ? "You've started this one." : suggestion?.reason || "Your plan runs " + dayDate(plan.startsOn) + " to " + dayDate(plan.endsOn) + "."}{session && !open && " About " + session.minutes + " minutes."}</p>
      <div className="row">
        {session && <button className="btn primary big" data-testid="start" onClick={() => { if (open) location.hash = "#/session/" + encodeURIComponent(open.sessionKey!); else openSession(session.key, today); }}>{open ? "Carry on" : "Start"}</button>}
        <button className={"btn big" + (session ? "" : " primary")} data-testid="pick" onClick={() => setPicking(true)}>{session ? "Something else" : "Pick a session"}</button>
      </div>
      {picking && <PickSheet today={today} onClose={() => setPicking(false)} />}
    </section>
  );
}

function PickSheet({ today, onClose }: { today: string; onClose: () => void }) {
  const base = Store.basePlan()!;
  const [date, setDate] = useState(today);
  const plan = Store.planOn(date)!;
  const block = blockOn(plan, date), done = Store.finished();
  return (
    <Sheet title="Pick a session" onClose={onClose}>
      <label className="label" htmlFor="pick-date">When was it?</label>
      <input id="pick-date" type="date" className="field" value={date} max={today} min={base.startsOn} data-testid="pick-date" onChange={(e) => setDate(e.target.value || today)} />
      <div className="list">
        {plan.sessions.map((s) => {
          const n = block ? done.filter((d) => d.key === s.key && d.date >= block.from && d.date <= block.to).length : 0;
          return (
            <button key={s.key} className="listrow" data-testid={"pick-" + s.key} onClick={() => { onClose(); openSession(s.key, date); }}>
              <span><b>{s.name}</b><span className="dim">{s.minutes} min{s.where ? ", " + s.where : ""}</span></span>
              <span className="dim">{s.perBlock ? n + " of " + Math.ceil(s.perBlock * (block?.days || 14) / 14) : n ? n + " done" : "extra"}</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

function BlockStrip({ block, done, today }: { block: Block; done: Done[]; today: string }) {
  const inBlock = done.filter((d) => d.date >= block.from && d.date <= block.to);
  const left = daysBetween(today, block.to) + 1;
  return (
    <section className="block" aria-label={"This " + span(block)}>
      <div className="split"><h2>This {span(block)}</h2><p><b>{inBlock.length}</b> of {block.target} sessions</p></div>
      <div className="days" style={{ gridTemplateColumns: "repeat(" + Math.min(block.days, 7) + ", 1fr)" }}>
        {Array.from({ length: block.days }, (_, i) => {
          const d = addDays(block.from, i), n = inBlock.filter((x) => x.date === d).length;
          return <span key={d} className={"day" + (n ? " on" : "") + (d === today ? " now" : "") + (d > today ? " later" : "")} title={dayDate(d) + ": " + n + " done"}>{n > 1 ? n : dayDate(d)[0]}</span>;
        })}
      </div>
      <p className="dim">{inBlock.length >= block.target ? "Target hit." : inBlock.length >= block.floor ? "Past your minimum of " + block.floor + "." : "Your minimum is " + block.floor + "."} {left === 1 ? "Last day." : left + " days left."}</p>
    </section>
  );
}

/** Explicit Log button; the box keeps your number until the database confirms it. */
function Weight({ phase }: { phase: Phase | null | undefined }) {
  const today = todayDate();
  const [date, setDate] = useState(today);
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const key = Store.bodyweightSaveKey(date);
  const st = Store.queue.keyState(key);
  const latest = Store.bodyweightEntries().find((b) => b.id);
  const w = Store.weighIns(), now = weekAverage(w, today), before = weekAverage(w, addDays(today, -7));
  const move = now && before ? now.avg - before.avg : null;

  // Clear the box only once the database has confirmed this exact entry.
  useEffect(() => { if (submitted === key && st?.state === "saved") { setText(""); setSubmitted(null); } }, [submitted, key, st?.state]);
  const busy = submitted === key && (st?.state === "saving" || st?.state === "pending");

  return (
    <section className="panel" data-testid="bodyweight-card">
      <div className="split"><h2>Weight</h2><p className="dim">{latest ? "last: " + latest.weight + " kg, " + relativeDate(latest.measuredOn, today) : "no weigh-ins yet"}</p></div>
      <form className="weigh" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { Store.logBodyweight(date, text); setSubmitted(key); } }}>
        <input className="field" type="date" value={date} max={today} aria-label="Date" onChange={(e) => setDate(e.target.value || today)} />
        <NumInput className="field num" value={text} onChange={setText} placeholder="kg" ariaLabel="Weight in kg" testId="bodyweight-input" saveKeys={submitted ? [submitted] : []} />
        <button className="btn primary" data-testid="bodyweight-log" disabled={busy}>{busy ? "Saving…" : "Log"}</button>
      </form>
      {now && <p>This week's average is <b>{now.avg.toFixed(1)} kg</b>{move == null ? "." : Math.abs(move) < 0.05 ? ", the same as last week." : ", " + (move < 0 ? "down " : "up ") + Math.abs(move).toFixed(1) + " on last week."}</p>}
      {phase && <p className="dim">{phase.aim}.</p>}
    </section>
  );
}

function CheckIn({ plan, today }: { plan: Plan; today: string }) {
  const c = plan.checkins.find((x) => { const n = daysBetween(today, x.date); return n >= -3 && n <= 7; });
  if (!c) return null;
  return <section className="panel"><h2>Check-in {relativeDate(c.date, today)}</h2><p>{c.items.join(". ")}.</p></section>;
}
