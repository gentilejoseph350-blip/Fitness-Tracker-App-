/* Insights: the dashboard. Widgets you can drag about, add and take off (see data/home.ts), under
   one line that says where you are in the programme. */
import { useState } from "react";
import * as Garmin from "../data/garmin";
import * as Store from "../data/store";
import { CallCard } from "../components/CallCard";
import { CheckInSheet, PressureAdvice } from "../components/CheckInSheet";
import { CoachCards } from "../components/CoachCards";
import { ICONS, Sheet, tie, toast } from "../components/common";
import { HomeSheet } from "../components/HomeSheet";
import { InsightCard } from "../components/InsightCard";
import { MuscleMap, muscleWords } from "../components/MuscleMap";
import { ExtraSheet, MoveSheet, ShortSheet } from "../components/PlanSheets";
import { ReviewCard } from "../components/ReviewCard";
import { BatteryTile, FoodTile, GoalTile, HrTile, HrvTile, RecoveryTile, SleepTile, StepsTile, StressTile, Vo2Tile, WaterTile, WeightTile } from "../components/Tiles";
import { UpdateNeeded } from "../components/UpdateNeeded";
import { KeyNotice, useGarmin, WatchFound } from "../components/Watch";
import { ThisWeek } from "../components/WeekBoxes";
import { WidgetGrid } from "../components/WidgetGrid";
import { CardHead, Chip, ProgrammeLine, TYPE_ICON } from "../components/Widgets";
import { Wins } from "../components/Wins";
import { todaysCall } from "../data/call";
import { musclesIn, personalBests } from "../data/figures";
import { homeKind, homeParts, putInOrder, setHome as putBack, showWidget, type HomeId } from "../data/home";
import { bestHref, setWords, shareHref } from "../data/share";
import { NoPlan } from "./Plan";
import { addDays, dayDate, daysBetween, longDate, mondayOf, relativeDate, todayDate } from "../lib/dates";
import { quota, schemeText, snapshotOf, weekOf, type Plan } from "../lib/plan";
import { CHECKS, isCheckKind, pressureAverage, pressureLevel, pressureNote, resultText, whatFor, type CheckKind } from "../lib/checkins";

export function openSession(planKey: string, date: string) { location.hash = "#/session/" + encodeURIComponent(Store.sessionKeyFor(planKey, date)); }

/* Only the session's button is yellow on this screen: it's the one thing to do next. */
export function InsightsView() {
  useGarmin();
  const today = todayDate(), plan = Store.planOn(today), parts = homeParts().filter((p) => p.shown), called = parts.some((p) => p.id === "call");
  const [editing, setEditing] = useState(false), [listing, setListing] = useState(false), [extra, setExtra] = useState(false), locked = Store.needsStage1();
  const edit = () => { if (locked) setListing(true); else setEditing(true); };
  /** What each widget shows, or nothing when there's nothing to say. The order is yours: see data/home.ts. */
  const SHOWS: Record<HomeId, () => React.ReactNode> = {
    call: () => <CallCard today={today} />,
    session: () => <>{plan && <TodaySession plan={plan} today={today} called={called} />}<WatchFound today={today} /></>,
    week: () => <ThisWeek more="#/plan" />,
    insight: () => <InsightCard today={today} />,
    sleep: () => <SleepTile today={today} />, recovery: () => <RecoveryTile today={today} />, weight: () => <WeightTile today={today} />, goal: () => <GoalTile today={today} />,
    food: () => <FoodTile today={today} />, steps: () => <StepsTile today={today} />, water: () => <WaterTile today={today} />,
    hr: () => <HrTile today={today} />, hrv: () => <HrvTile today={today} />, stress: () => <StressTile today={today} />, battery: () => <BatteryTile today={today} />, vo2: () => <Vo2Tile today={today} />,
    cards: () => <CoachCards today={today} />,
    wins: () => <Wins today={today} />,
    muscles: () => <Muscles today={today} />,
    review: () => <ReviewCard />,
    checkin: () => plan && <CheckIn plan={plan} today={today} />,
  };
  return (
    <div className="view insights">
      <header className="top">
        <div><p className="wordmark">FAT2FIT</p><p className="dim">{longDate(today)}</p></div>
        {!editing && <button className="btn quiet small" data-testid="edit-home" aria-label="Move, add or take off widgets" onClick={edit}>Edit</button>}
        <a className="iconbtn" href="#/settings" aria-label="Settings">{ICONS.settings()}</a>
      </header>
      {editing && <div className="editbar" role="group" aria-label="Arrange your widgets"><p>Hold one, then drag it.</p><button className="btn small withicon" data-testid="add-widget" onClick={() => setListing(true)}>{ICONS.plus()}Add</button><button className="btn small primary" data-testid="edit-done" onClick={() => setEditing(false)}>Done</button></div>}
      {plan && <ProgrammeLine plan={plan} today={today} href="#/plan" />}
      {Store.needsStage2() && <UpdateNeeded />}
      {!plan && !Store.needsUpdate() && <NoPlan />}
      {!plan && !Store.needsUpdate() && <NoPlanSession today={today} onExtra={() => setExtra(true)} />}
      <WidgetGrid items={parts.map((p) => { const k = homeKind(p.id); return { id: p.id, name: p.name, wide: !!k.wide, when: k.when, node: SHOWS[p.id]() }; })} editing={editing} locked={locked}
        onEdit={() => setEditing(true)} onOrder={putInOrder} onRemove={(id) => { const before = homeParts(); showWidget(id as HomeId, false); toast(homeKind(id as HomeId).name + " taken off", () => putBack(before)); }} />
      <KeyNotice today={today} />
      <ExportReminder today={today} />
      <div className="arrangehint"><button className="btn quiet" data-testid="arrange" onClick={() => (editing ? setListing(true) : edit())}>{editing ? "Add a widget" : "Edit widgets"}</button>{!editing && !locked && <p className="dim">Or press and hold any of them to move it.</p>}</div>
      {listing && <HomeSheet onClose={() => setListing(false)} />}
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
        <a className="btn small sharebtn" aria-label={"Share " + w.title} data-testid="to-share" href={shareHref("session", w.key)}>{ICONS.share()}Share</a></div>
    ); })}
    {b && <div className="donerow"><a href={bestHref(b)} data-testid="todays-best"><span className="tick">PB</span><span>{bests.length > 1 ? bests.length + " personal bests: " + bests.map((x) => x.name).join(", ") : "Personal best: " + b.name + " " + tie(setWords(b.set, b.load))}</span></a>
      <a className="btn small sharebtn" aria-label="Share your personal best" href={bestHref(b)}>{ICONS.share()}Share</a></div>}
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

/** `called` = the coach's call is on the screen too, so what it says isn't repeated. */
function TodaySession({ plan, today, called }: { plan: Plan; today: string; called: boolean }) {
  const [picking, setPicking] = useState(false), [moving, setMoving] = useState(false), [short, setShort] = useState(false), out = today < plan.startsOn ? "before" : today > plan.endsOn ? "after" : null;
  const moved = Store.moves(today).filter((m) => m.day > today), call = todaysCall(today)?.call.word;
  const suggestion = Store.suggestion(today), { open, finished } = todays(today), resting = !open && !finished.length && Store.prefs().restOn === today;
  const session = open || resting ? undefined : plan.sessions.find((s) => s.key === suggestion?.key);
  const snap = open ? open.snapshot : session && snapshotOf(plan, session.key, today), name = open?.title || session?.name, type = open?.type || session?.type;
  const why = open ? "You've started this one." : out === "before" ? "Your plan starts on " + dayDate(plan.startsOn) + ". You can still log anything you do before then." : out === "after" ? "Your plan finished on " + dayDate(plan.endsOn) + "." : suggestion && (session || !called) ? suggestion.reason : "";
  const about = session ? [session.minutes + " min", ...(session.items.length ? [session.items.length + (session.items.length === 1 ? " exercise" : " exercises")] : []), ...(session.cut ? ["changed for today"] : []), ...(session.ease ? ["lighter weights"] : [])] : [];
  const title = name || (finished.length ? "Done for today" : out === "before" ? "Nothing set for today" : out === "after" ? "Plan finished" : suggestion ? "Rest day" : "Pick a session");

  return (
    <section className="card in-train hero" aria-label="Today's session" data-testid="session-card">
      <DoneRows list={finished} />
      {(name || !called || out) && <div className="herotop"><Chip big icon={type ? TYPE_ICON[type] : finished.length ? "check" : out ? "flag" : "moon"} /><div><p className="label">Today's session</p><h1>{title}</h1></div></div>}
      {about.length > 0 && <p className="tags">{about.map((a) => <span key={a}>{a}</span>)}</p>}
      {snap && snap.items.length > 0 && (
        <ul className="preview">{snap.items.slice(0, 4).map((i) => <li key={i.id}><span>{i.name}</span><span>{schemeText(i)}</span></li>)}
          {snap.items.length > 4 && <li className="dim">and {snap.items.length - 4} more</li>}</ul>
      )}
      {why && <p className="why">{why}</p>}
      <div className="row">
        {name && <button className={"btn big" + (call === "rest" && !open && !suggestion?.bonus ? "" : " primary")} data-testid="start" onClick={() => { if (open) location.hash = hrefOf(open); else openSession(session!.key, today); }}>{open ? "Carry on" : "Start"}</button>}
        <button className={"btn big" + (name || finished.length || suggestion || out ? "" : " primary")} data-testid="pick" onClick={() => setPicking(true)}>{name ? "Something else" : finished.length ? "Do another session" : out ? "Log a session" : "Pick a session"}</button>
      </div>
      {session && !out && <div className="row lead">
        {(session.items.length > 0 || session.stages || session.cut) && <button className="btn quiet small" data-testid="short" onClick={() => setShort(true)}>{session.cut ? "Change today's version" : "Short on time?"}</button>}
        {today < plan.endsOn && <button className="btn quiet small" data-testid="move" onClick={() => setMoving(true)}>Do it another day</button>}</div>}
      {out === "after" && <div className="row"><a className="btn" href="#/progress">See how it went</a><a className="btn" href="#/plan">Load a new plan</a></div>}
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

function Muscles({ today }: { today: string }) {
  const m = musclesIn(mondayOf(today), today);
  return (
    <a className="card in-train" data-testid="muscles" href="#/muscles" aria-label={"Muscles this week. " + muscleWords(m.sets) + " Open the muscle map."}>
      <CardHead icon="body" title="Muscles this week" more />
      <MuscleMap sets={m.sets} />
      <span className="dim">{muscleWords(m.sets)} An estimate, from the sets you've logged.</span>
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

/** Shown from a week before a check-in to three days after. Each thing to measure ticks
    itself off once you've filled it in. */
function CheckIn({ plan, today }: { plan: Plan; today: string }) {
  const [fill, setFill] = useState<CheckKind | null>(null);
  const c = plan.checkins.find((x) => { const n = daysBetween(today, x.date); return n >= -3 && n <= 7; });
  if (!c && !fill) return null;
  const latestBp = Store.checkResults("blood_pressure")[0], alarming = latestBp?.date === today && pressureLevel(latestBp.result.systolic, latestBp.result.diastolic) === "very_high";
  const since = c ? addDays(c.date, -7) : today, bp = pressureAverage(Store.checkResults(), today);
  return (
    <section className="card in-body" data-testid="checkin"><CardHead icon="ruler" title={<>Measuring day {c && relativeDate(c.date, today)}</>} />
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
