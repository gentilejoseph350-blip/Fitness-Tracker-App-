import { Fragment, useState } from "react";
import * as Garmin from "../data/garmin";
import * as Store from "../data/store";
import { CallCard } from "../components/CallCard";
import { CheckInSheet, PressureAdvice } from "../components/CheckInSheet";
import { ICONS, Sheet, tie, toast } from "../components/common";
import { Glance } from "../components/Glance";
import { HomeSheet } from "../components/HomeSheet";
import { MuscleMap, muscleWords } from "../components/MuscleMap";
import { ExtraSheet, MoveSheet, ShortSheet } from "../components/PlanSheets";
import { ReviewCard } from "../components/ReviewCard";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { KeyNotice, useGarmin, WatchFound } from "../components/Watch";
import { WeighForm } from "../components/WeighForm";
import { todaysCall } from "../data/call";
import { metric, musclesIn, personalBests, sessionsIn, sleepOn, usual } from "../data/figures";
import { homeParts, type HomeId } from "../data/home";
import { bestHref, setWords, shareHref } from "../data/share";
import { TodayNumbers } from "./Food";
import { NoPlan } from "./Plan";
import { weekLine } from "../lib/call";
import { addDays, dayDate, daysBetween, longDate, mondayOf, relativeDate, todayDate } from "../lib/dates";
import { phaseOn, quota, schemeText, snapshotOf, weekOf, weekOn, type Phase, type Plan } from "../lib/plan";
import { weekAverage } from "../lib/training";
import { CHECKS, hoursText, isCheckKind, pressureAverage, pressureLevel, pressureNote, resultText, tileText, whatFor, type CheckKind } from "../lib/checkins";

export function openSession(planKey: string, date: string) { location.hash = "#/session/" + encodeURIComponent(Store.sessionKeyFor(planKey, date)); }

/* Only the session is yellow on this screen: it's the one thing to do next. */
export function TodayView() {
  useGarmin();
  const today = todayDate(), plan = Store.planOn(today), phase = plan && phaseOn(plan, today), parts = homeParts().filter((p) => p.shown), called = parts.some((p) => p.id === "call");
  const [arranging, setArranging] = useState(false), [extra, setExtra] = useState(false);
  /** What each part shows, or nothing when there's nothing to say. The order is yours: see data/home.ts. */
  const PARTS: Record<HomeId, () => React.ReactNode> = {
    call: () => <CallCard today={today} />,
    session: () => <>{plan && <TodaySession plan={plan} today={today} phase={phase} called={called} />}<WatchFound today={today} /></>,
    week: () => <WeekStrip plan={plan} today={today} />,
    glance: () => <Glance today={today} />,
    muscles: () => <Muscles today={today} />,
    review: () => <ReviewCard />,
    checkin: () => plan && <CheckIn plan={plan} today={today} />,
    targets: () => phase && <TodayNumbers today={today} phase={phase} />,
    recovery: () => <Recovery today={today} />,
    weight: () => <Weight phase={phase} />,
  };
  return (
    <div className="view">
      <header className="top">
        <div><p className="wordmark">FAT2FIT</p><p className="dim">{longDate(today)}</p></div>
        <button className="btn quiet small" data-testid="edit-home" aria-label="Edit this screen" onClick={() => setArranging(true)}>Edit</button>
        <a className="iconbtn" href="#/settings" aria-label="Settings">{ICONS.settings()}</a>
      </header>
      {Store.needsStage2() && <UpdateNeeded />}
      {!plan && !Store.needsUpdate() && <NoPlan />}
      {!plan && !Store.needsUpdate() && <NoPlanSession today={today} onExtra={() => setExtra(true)} />}
      {parts.map((p) => <Fragment key={p.id}>{PARTS[p.id]()}</Fragment>)}
      <KeyNotice today={today} />
      <ExportReminder today={today} />
      <button className="btn quiet" data-testid="arrange" onClick={() => setArranging(true)}>Change this screen</button>
      {arranging && <HomeSheet onClose={() => setArranging(false)} />}
      {extra && <ExtraSheet date={today} onClose={() => setExtra(false)} />}
    </div>
  );
}

const hrefOf = (w: Store.Workout) => "#/session/" + encodeURIComponent(w.sessionKey!);
/** Today's sessions so far: the one you're in the middle of, and any you've finished. */
function todays(today: string) {
  const mine = Store.workoutsNewestFirst().filter((w) => w.date === today && !w.legacy && w.snapshot && w.sessionKey && Store.hasContent(w));
  return { open: mine.find((w) => !w.completed), finished: mine.filter((w) => w.completed) };
}
/** What you've finished today, ready to share, and any personal best you set. */
function DoneRows({ list }: { list: Store.Workout[] }) {
  const bests = list.length ? personalBests().filter((b) => b.date === list[0].date) : [], b = bests[0];
  return <>
    {list.map((w) => { const m = Garmin.minutesFor(w); return (
      <div key={w.key} className="donerow"><a href={hrefOf(w)}><span className="tick">{ICONS.check()}</span>{w.title} done{m && ", " + m.n + " min"}</a>
        <a className="iconbtn" aria-label={"Share " + w.title} data-testid="to-share" href={shareHref("session", w.key)}>{ICONS.share()}</a></div>
    ); })}
    {b && <div className="donerow"><a href={bestHref(b)} data-testid="todays-best"><span className="tick">PB</span><span>{bests.length > 1 ? bests.length + " personal bests: " + bests.map((x) => x.name).join(", ") : "Personal best: " + b.name + " " + tie(setWords(b.set, b.load))}</span></a>
      <a className="iconbtn" aria-label="Share your personal best" href={bestHref(b)}>{ICONS.share()}</a></div>}
  </>;
}
function NoPlanSession({ today, onExtra }: { today: string; onExtra: () => void }) {
  const { open, finished } = todays(today);
  return (
    <section>
      <DoneRows list={finished} />
      {open && <a className="btn primary big wide" href={hrefOf(open)}>Carry on with {open.title}</a>}
      <button className="btn big wide" data-testid="log-extra" onClick={onExtra}>Log a session</button>
    </section>
  );
}

/** `called` = the coach's call is on the screen above, so what it says isn't repeated. */
function TodaySession({ plan, today, phase, called }: { plan: Plan; today: string; phase: Phase | null | undefined; called: boolean }) {
  const [picking, setPicking] = useState(false), [moving, setMoving] = useState(false), [short, setShort] = useState(false);
  const moved = Store.moves(today).filter((m) => m.day > today), call = todaysCall(today)?.call.word;
  const suggestion = Store.suggestion(today), { open, finished } = todays(today), resting = !open && !finished.length && Store.prefs().restOn === today;
  const session = open || resting ? undefined : plan.sessions.find((s) => s.key === suggestion?.key);
  const snap = open ? open.snapshot : session && snapshotOf(plan, session.key, today), name = open?.title || session?.name;
  const why = open ? "You've started this one." : suggestion ? (session || !called ? suggestion.reason : "") : "Your plan runs " + dayDate(plan.startsOn) + " to " + dayDate(plan.endsOn) + ".";
  const about = session ? (session.cut ? "Changed for today: about " : "About ") + session.minutes + " minutes" + (session.ease ? ", lighter weights." : ".") : "";

  return (
    <section className="hero">
      <p className="kicker">{phase ? phase.name + ", week " + weekOn(plan, today) : today < plan.startsOn ? "Starts " + dayDate(plan.startsOn) : "Plan finished"}</p>
      <DoneRows list={finished} />
      <h1>{name || (finished.length ? "Done for today" : suggestion ? "Rest day" : "Pick a session")}</h1>
      {snap && snap.items.length > 0 && (
        <ul className="preview">{snap.items.slice(0, 4).map((i) => <li key={i.id}><span>{i.name}</span><span>{schemeText(i)}</span></li>)}
          {snap.items.length > 4 && <li className="dim">and {snap.items.length - 4} more</li>}</ul>
      )}
      {(why || about) && <p className="why">{[why, about].filter(Boolean).join(" ")}</p>}
      <div className="row">
        {name && <button className={"btn big" + (call === "rest" && !open && !suggestion?.bonus ? "" : " primary")} data-testid="start" onClick={() => { if (open) location.hash = hrefOf(open); else openSession(session!.key, today); }}>{open ? "Carry on" : "Start"}</button>}
        <button className={"btn big" + (name || finished.length || suggestion ? "" : " primary")} data-testid="pick" onClick={() => setPicking(true)}>{name ? "Something else" : "Pick a session"}</button>
      </div>
      {session && today >= plan.startsOn && <div className="row lead">
        {(session.items.length > 0 || session.stages || session.cut) && <button className="btn quiet small" data-testid="short" onClick={() => setShort(true)}>{session.cut ? "Change today's version" : "Short on time?"}</button>}
        {today < plan.endsOn && <button className="btn quiet small" data-testid="move" onClick={() => setMoving(true)}>Do it another day</button>}</div>}
      {moved.map((m) => (
        <p key={m.id} className="movedrow"><span>{plan.sessions.find((x) => x.key === m.key)?.name} is on {dayDate(m.day)}</span>
          <button className="link" onClick={() => { Store.undoChange(m.id); toast("Move undone"); }}>Undo</button></p>
      ))}
      {moving && session && <MoveSheet session={session} onClose={() => setMoving(false)} />}
      {short && session && <ShortSheet session={session.key} date={today} onClose={() => setShort(false)} />}
      {picking && <PickSheet today={today} onClose={() => setPicking(false)} />}
    </section>
  );
}

/** Monday to Sunday: the days you trained, against the week's target. */
function WeekStrip({ plan, today }: { plan: Plan | null | undefined; today: string }) {
  const w = plan && weekOf(plan, today), from = mondayOf(today), to = addDays(from, 6), done = sessionsIn(from, to), daysLeft = daysBetween(today, to) + (done.some((d) => d.date === today) ? 0 : 1);
  if (!w && !done.length) return null;
  return (
    <section className="thisweek" aria-label="This week">
      <div className="split"><h2>This week</h2><p><b>{done.length}</b> {w ? "of " + w.target + " sessions" : done.length === 1 ? "session" : "sessions"}</p></div>
      <a className="days week" href="#/plan" aria-label="Open this week's plan">{Array.from({ length: 7 }, (_, i) => {
        const d = addDays(from, i), n = done.filter((x) => x.date === d).length;
        return <span key={d} className={"day" + (n ? " on" : "") + (d === today ? " now" : "") + (d > today ? " later" : "")} title={dayDate(d) + ": " + n + " done"}>{n > 1 ? n : dayDate(d)[0]}</span>;
      })}</a>
      {w && <p className="dim">{weekLine(done.length, w, daysLeft)}</p>}
    </section>
  );
}
function Muscles({ today }: { today: string }) {
  const m = musclesIn(mondayOf(today), today);
  return (
    <section data-testid="muscles"><div className="split"><h2>Muscles this week</h2><a className="more" href="#/muscles">See each one{ICONS.right()}</a></div>
      <a className="plainlink" href="#/muscles" aria-label="Open the muscle map"><MuscleMap sets={m.sets} /></a>
      <p className="dim">{muscleWords(m.sets)} An estimate, from the sets you've logged.</p>
    </section>
  );
}

/** Last night, from the watch, and anything that's well off your usual. */
function Recovery({ today }: { today: string }) {
  const sleep = sleepOn(today), g = Garmin.dayOn(today), usually = (id: string) => usual(metric(id), today), off = (v: number | null | undefined, id: string, by: number) => { const u = usually(id); return v != null && u != null && Math.abs(v - u) >= by ? v - u : 0; };
  if (sleep == null && !g?.hr_rest && !g?.hrv) return null;
  const s = off(sleep, "sleep", 0.75), h = off(g?.hr_rest, "hr", 4), v = off(g?.hrv, "hrv", (usually("hrv") || 0) * 0.12), word = (n: number) => (n > 0 ? "above" : "below");
  const notes = [s && hoursText(Math.abs(s)) + (s > 0 ? " more sleep than usual" : " less sleep than usual"), h && "resting heart rate " + Math.round(Math.abs(h)) + " " + word(h) + " usual", v && "HRV " + word(v) + " usual"].filter((x): x is string => !!x).join(", ");
  return (
    <a className="targets nights" href="#/progress" data-testid="recovery" aria-label="Sleep and recovery. Open Progress.">
      <div><b>{sleep == null ? "–" : tileText(hoursText(sleep))}</b><span>sleep</span></div>
      <div><b>{g?.hr_rest || "–"}</b><span>resting heart rate</span></div>
      <div><b>{g?.hrv || "–"}</b><span>HRV</span></div>
      {notes && <p className="dim">{notes.replace(/^./, (c) => c.toUpperCase())}.</p>}
    </a>
  );
}

function PickSheet({ today, onClose }: { today: string; onClose: () => void }) {
  const start = Store.currentPlan()!.plan.startsOn;
  const [date, setDate] = useState(today), [extra, setExtra] = useState(false);
  const plan = Store.planOn(date)!;
  const week = weekOf(plan, date), done = Store.finished();
  if (extra) return <ExtraSheet date={date} onClose={onClose} />;
  return (
    <Sheet title="Pick a session" onClose={onClose}>
      <label className="label" htmlFor="pick-date">When was it?</label>
      <input id="pick-date" type="date" className="field" value={date} max={today} min={start < today ? start : undefined} data-testid="pick-date" onChange={(e) => setDate(e.target.value || today)} />
      <div className="list">
        {plan.sessions.map((s) => {
          const from = week?.from || mondayOf(date), count = (a: string) => done.filter((d) => d.key === s.key && d.date >= a && d.date < addDays(a, 7)).length, n = count(from);
          const due = week ? quota(s, week, count(addDays(from, -7))) : 0;
          return (
            <button key={s.key} className="listrow" data-testid={"pick-" + s.key} onClick={() => { onClose(); openSession(s.key, date); }}>
              <span><b>{s.name}</b><span className="dim">{s.minutes} min{s.where ? ", " + s.where : ""}</span></span>
              <span className="dim">{due ? n + " of " + due : n ? n + " done" : s.perBlock ? "not due" : "extra"}</span>
            </button>
          );
        })}
        <button className="listrow" data-testid="pick-extra" onClick={() => setExtra(true)}><span><b>Something not in your plan</b><span className="dim">A game, a run, a class with a friend</span></span><span className="chev">{ICONS.right()}</span></button>
      </div>
    </Sheet>
  );
}

function Weight({ phase }: { phase: Phase | null | undefined }) {
  const today = todayDate(), waits = (day: string) => Store.queue.keyState(Store.bodyweightSaveKey(day))?.state === "waiting";
  const latest = Store.bodyweightEntries().find((b) => b.id || waits(b.measuredOn));
  const w = Store.weighIns(), now = weekAverage(w, today), before = weekAverage(w, addDays(today, -7)), move = now && before ? now.avg - before.avg : null;
  return (
    <section className="panel" data-testid="bodyweight-card">
      <div className="split"><h2>Weight</h2><p className="dim">{latest ? "last: " + latest.weight + " kg, " + relativeDate(latest.measuredOn, today) + (waits(latest.measuredOn) ? ", waiting to send" : "") : "no weigh-ins yet"}</p></div>
      <WeighForm />
      {now && <p>This week's average is <b>{now.avg.toFixed(1)} kg</b>{move == null ? "." : Math.abs(move) < 0.05 ? ", the same as last week." : ", " + (move < 0 ? "down " : "up ") + Math.abs(move).toFixed(1) + " on last week."}</p>}
      {phase && <p className="dim">{phase.aim}.</p>}
    </section>
  );
}

/** Shown from a week before a check-in to three days after. Each thing to measure ticks
    itself off once you've filled it in. */
function CheckIn({ plan, today }: { plan: Plan; today: string }) {
  const [fill, setFill] = useState<CheckKind | null>(null);
  const c = plan.checkins.find((x) => { const n = daysBetween(today, x.date); return n >= -3 && n <= 7; });
  if (!c && !fill) return null;
  const latestBp = Store.checkResults("blood_pressure")[0], alarming = latestBp?.date === today && pressureLevel(latestBp.result.systolic, latestBp.result.diastolic) === "very_high";
  const since = c ? addDays(c.date, -7) : today, bp = pressureAverage(Store.checkResults(), today);
  return (
    <section className="panel" data-testid="checkin"><h2>Check-in {c && relativeDate(c.date, today)}</h2>
      <div className="list tight">{c?.items.map((item) => {
        const kind = whatFor(item), done = isCheckKind(kind) ? Store.checkResults(kind).find((r) => r.date >= since) : undefined;
        return (
          <div className="listrow" key={item}>
            <span><b>{item}</b>{done && <span className="dim">{resultText(done)}, {relativeDate(done.date, today)}{pressureNote(done)}</span>}</span>
            {isCheckKind(kind) ? <button className="btn small" aria-label={"Fill in " + CHECKS[kind].name.toLowerCase()} data-testid={"fill-" + kind} onClick={() => setFill(kind)}>{done ? "Add another" : "Fill in"}</button>
              : kind === "lifts" ? <a className="btn small" href="#/lifts">Best lifts</a> : kind === "photos" ? <a className="btn small" href="#/photos">Photos</a> : <span />}
          </div>
        );
      })}</div>
      {alarming && <PressureAdvice systolic={latestBp.result.systolic} diastolic={latestBp.result.diastolic} />}
      {bp && <p>Blood pressure average over {bp.n} readings this week: <b>{bp.systolic}/{bp.diastolic}</b>.{["high", "very_high"].includes(pressureLevel(bp.systolic, bp.diastolic)) && " That's high. Take these readings to your GP."}</p>}
      {fill && <CheckInSheet kind={fill} onClose={() => setFill(null)} />}
    </section>
  );
}

const EXPORT_EVERY_DAYS = 14;
/** The free database keeps no backups you can restore, so nudge now and then. */
function ExportReminder({ today }: { today: string }) {
  const p = Store.prefs(), all = Store.workoutsNewestFirst().filter(Store.hasContent), oldest = all[all.length - 1];
  if (Store.needsStage1() || Store.isPartial() || !oldest || daysBetween(oldest.date, today) < 7) return null;
  const last = p.lastExportAt?.slice(0, 10);
  if ((last && daysBetween(last, today) < EXPORT_EVERY_DAYS) || (p.exportLaterUntil && p.exportLaterUntil > today)) return null;
  return (
    <section className="panel" data-testid="export-reminder"><h2>Save a copy of your data</h2>
      <p>{last ? "Your last export was " + relativeDate(last, today) + "." : "You haven't exported yet."} The free database has no backups you can restore.</p>
      <div className="row"><a className="btn" href="#/settings">Export</a><button className="btn quiet" onClick={() => Store.setPrefs({ exportLaterUntil: addDays(today, 7) })}>Ask me next week</button></div>
    </section>
  );
}
