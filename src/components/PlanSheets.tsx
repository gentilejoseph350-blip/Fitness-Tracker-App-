/* Small forms that edit the plan. Each says what it will do first, and each can be undone,
   straight away or later in Settings. The coach makes the same changes through coach/actions.ts. */
import { useState } from "react";
import * as Store from "../data/store";
import { Choice, NumInput, Sheet, toast } from "./common";
import { FileBox } from "./FileBox";
import { NumBox, SayFields, TextBox } from "./Mic";
import { PlanUpload } from "./PlanUpload";
import { startToSuggest } from "../lib/planRead";
import { UpdateNeeded } from "./UpdateNeeded";
import { addDays, dayDate, daysBetween, relativeDate, todayDate } from "../lib/dates";
import { foodTargets } from "../lib/food";
import { goalWeight, schemeText, snapshotOf, type ChangeBody, type Phase, type PlannedCheckIn, type PlanSession, type SessionFields, type SessionType } from "../lib/plan";
import { slug } from "../lib/planBuild";
import { spokenWeight } from "../lib/spoken";
import { num } from "../lib/training";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const planNow = () => Store.currentPlan()!.plan;

/** Make a change, close the panel and say so with Undo beside it, or say what's wrong and stay
    open. What `go` gives back is the change to undo. */
function useChange(onClose: () => void) {
  const [error, setError] = useState<string | null>(null);
  /** True if it went through. */
  const act = (go: () => string | void, done: string): boolean => { try { const id = go(); toast(done, id ? () => Store.undoChange(id) : undefined); onClose(); return true; } catch (e) { setError((e as Error).message); return false; } };
  return { error: error && <p className="outcome bad" role="alert">{error}</p>, act, change: (body: ChangeBody, done: string) => act(() => Store.changePlan(body, todayDate(), null), done) };
}
/** Every one of these needs the stage 1 database update. */
function PlanSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <Sheet title={title} onClose={onClose}>{Store.needsStage1() ? <UpdateNeeded /> : children}</Sheet>;
}

// ---------------- one session, one day ----------------
export function MoveSheet({ session, onClose }: { session: PlanSession; onClose: () => void }) {
  const today = todayDate(), plan = planNow(), first = plan.startsOn > today ? plan.startsOn : today;
  const already = Store.moves(today).find((m) => m.key === session.key);
  const [day, setDay] = useState(already?.day || addDays(first, 1));
  const { error, act } = useChange(onClose);
  const problem = Store.changeBlocked({ kind: "move_session", payload: { session: session.key, day } }, today);
  return (
    <PlanSheet title={"Move " + session.name} onClose={onClose}>
      <label className="label" htmlFor="move-day">Do it on</label>
      <input id="move-day" type="date" className="field" value={day} min={first} max={plan.endsOn} data-testid="move-day" onChange={(e) => setDay(e.target.value || day)} />
      {session.days && session.days.length < 7 && <p className="dim">{session.name} runs on {session.days.map((d) => DAYS[d - 1]).join(", ")}.</p>}
      <p className={"outcome" + (problem ? " bad" : "")} role="status">{problem || "The app will suggest it on " + dayDate(day) + ". The rest of your plan stays where it is."}</p>
      {error}
      <button className="btn primary wide" disabled={!!problem} onClick={() => act(() => Store.moveSession(session.key, day), session.name + " is now on " + dayDate(day))} data-testid="move-confirm">Move it</button>
      {already && <button className="btn quiet wide" onClick={() => act(() => Store.undoChange(already.id), "Move undone")}>Undo the move to {dayDate(already.day)}</button>}
    </PlanSheet>
  );
}

const SHORT = [20, 30, 45, 60];
/** Less time, or not up to much: what to keep and how heavy, for one session on one day. */
export function ShortSheet({ session, date, onClose }: { session: string; date: string; onClose: () => void }) {
  const was = Store.adjusted(session, date), before = was?.kind === "adjust_session" ? was.payload : null, wholeWeek = !!was && was.from !== was.to;   // from a lighter week
  const plan = Store.uncut(date)!, full = plan.sessions.find((x) => x.key === session)!, usual = full.minutes;
  const [mins, setMins] = useState(before && before.minutes < usual ? before.minutes : SHORT.filter((n) => n < usual)[1] || 0), [light, setLight] = useState(!!before && before.ease < 1);
  const { error, act } = useChange(onClose);
  const body = Store.adjustment(session, date, mins, light), keep = body?.kind === "adjust_session" ? new Map(body.payload.keep.map((k) => [k.item, k.sets])) : new Map<string, number>();
  const all = snapshotOf(plan, session, date)?.items || [], out = all.filter((i) => !keep.has(i.id)), same = !light && (!mins || mins >= usual) && !wholeWeek;
  return (
    <PlanSheet title={"Change " + full.name + " " + (date === todayDate() ? "for today" : "on " + dayDate(date))} onClose={onClose}>
      <p className="label">How long have you got?</p>
      <Choice label="How long have you got?" value={String(mins && mins < usual ? mins : 0)} options={[...SHORT.filter((n) => n < usual).slice(0, 3).map((n) => ({ v: String(n), text: n + " min" })), { v: "0", text: "All " + usual }]} onChange={(v) => setMins(Number(v))} />
      <p className="label">How heavy?</p>
      <Choice label="How heavy?" value={light ? "light" : "usual"} options={[{ v: "usual", text: "As planned" }, { v: "light", text: "Lighter" }]} onChange={(v) => setLight(v === "light")} />
      {light && <p className="dim">About 10% off the weights and a set fewer. Good after a bad night or when you're run down.</p>}
      {all.length > 0 && !same && <div className="outcome" data-testid="short-preview"><p>{all.filter((i) => keep.has(i.id)).map((i) => i.name + ", " + schemeText({ ...i, sets: keep.get(i.id)! })).join("; ")}.</p>{out.length > 0 && <p className="dim">Leaves out {out.map((i) => i.name).join(", ")}.</p>}</div>}
      {error}
      <button className="btn primary wide" disabled={same} data-testid="short-confirm" onClick={() => act(() => Store.adjustSession(session, date, mins, light), "Changed for that day only")}>Use this version</button>
      {was && <button className="btn quiet wide" onClick={() => act(() => Store.undoChange(was.id), "Back to the full session")}>{wholeWeek ? "End the lighter week for this session" : "Put it back to normal"}</button>}
    </PlanSheet>
  );
}

const TYPES: { v: SessionType; text: string }[] = [{ v: "weights", text: "Weights" }, { v: "cardio", text: "Cardio" }, { v: "class", text: "Class or sport" }, { v: "swim", text: "Swim" }];
/** Something that isn't in the plan. */
export function ExtraSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const [name, setName] = useState(""), [type, setType] = useState<SessionType>("weights");
  const go = () => { const w = Store.addExtra(name, type, date); onClose(); location.hash = "#/session/" + encodeURIComponent(w.sessionKey!); };
  return (
    <Sheet title="Something not in your plan" onClose={onClose}>
      <label className="label" htmlFor="extra-name">What is it?</label>
      <TextBox id="extra-name" value={name} maxLength={60} placeholder="5-a-side, a run, arms" testId="extra-name" onChange={setName} />
      <div className="two-by-two"><Choice label="Kind" value={type} options={TYPES} onChange={setType} /></div>
      <p className="dim">{date === todayDate() ? "It" : "It's for " + dayDate(date) + ". It"} goes in your history and counts towards your week.</p>
      <button className="btn primary wide" disabled={!name.trim()} onClick={go} data-testid="extra-go">Open it</button>
    </Sheet>
  );
}

// ---------------- goal, check-ins, rules ----------------
export function GoalSheet({ onClose }: { onClose: () => void }) {
  const plan = planNow(), kg0 = goalWeight(plan);
  const [goal, setGoal] = useState(plan.goal);
  const [kg, setKg] = useState(kg0 == null ? "" : num(kg0));
  const { error, change } = useChange(onClose);
  const save = () => {
    const n = kg.trim() ? Number(kg.replace(",", ".")) : null;
    if (goal.trim() === plan.goal && n === kg0) onClose(); else change({ kind: "set_goal", payload: { goal: goal.trim(), kg: n } }, "Goal changed");
  };
  return (
    <PlanSheet title="Your goal" onClose={onClose}>
      <label className="label" htmlFor="goal-text">In your own words</label>
      <FileBox what="their goal, in a sentence or two" id="goal-text" rows={3} maxLength={400} value={goal} testId="goal-text" onChange={setGoal} />
      <label className="inline"><span>Goal weight<span className="dim">kg, drawn on your weight chart</span></span><NumBox className="field num" value={kg} onChange={setKg} read={spokenWeight} testId="goal-kg" /></label>
      {error}
      <button className="btn primary wide" onClick={save} data-testid="goal-save">Save goal</button>
      {!location.hash.startsWith("#/progress") && <a className="btn quiet wide" href="#/progress">See how far you've come</a>}
    </PlanSheet>
  );
}

export function CheckInEditor({ checkin, onClose }: { checkin?: PlannedCheckIn; onClose: () => void }) {
  const today = todayDate(), plan = planNow(), from = plan.startsOn > today ? plan.startsOn : today;
  const [date, setDate] = useState(checkin?.date || addDays(from, 7));
  const [text, setText] = useState(checkin?.items.join("\n") || "");
  const [id] = useState(() => checkin?.id || "c-" + crypto.randomUUID().slice(0, 8));
  const { error, change } = useChange(onClose);
  const save = () => {
    const items = lines(text);
    if (checkin && checkin.date === date && checkin.items.join("\n") === items.join("\n")) onClose(); else change({ kind: "set_checkin", payload: { id, date, items } }, checkin ? "Check-in changed" : "Check-in added");
  };
  return (
    <PlanSheet title={checkin ? "Check-in on " + dayDate(checkin.date) : "Add a check-in"} onClose={onClose}>
      <label className="label" htmlFor="ci-date">Date</label>
      <input id="ci-date" type="date" className="field" value={date} min={plan.startsOn} max={plan.endsOn} data-testid="ci-date" onChange={(e) => setDate(e.target.value || date)} />
      <label className="label" htmlFor="ci-items">What to check, one per line</label>
      <FileBox what="what gets measured at a check-in, one a line" id="ci-items" rows={5} lines value={text} placeholder={"InBody\n2 km row\nBlood pressure"} testId="ci-items" onChange={setText} />
      {error}
      <button className="btn primary wide" onClick={save} data-testid="ci-save">{checkin ? "Save check-in" : "Add it"}</button>
      {checkin && <button className="btn danger wide" onClick={() => { if (confirm("Take the check-in on " + dayDate(checkin.date) + " out of your plan? Results you've filled in stay. You can undo this.")) change({ kind: "remove_checkin", payload: { id } }, "Check-in removed"); }}>Remove this check-in</button>}
    </PlanSheet>
  );
}
const lines = (text: string) => text.split("\n").map((x) => x.trim()).filter(Boolean);

/** The rules to read, and a tap away, to change. */
export function RulesSheet({ onClose }: { onClose: () => void }) {
  const was = planNow().rules, [text, setText] = useState(was.join("\n")), [changing, setChanging] = useState(!was.length);
  const { error, change } = useChange(onClose);
  if (!changing) return (
    <Sheet title="Your rules" onClose={onClose}>
      <ol className="rulelist" data-testid="rules-list">{was.map((r, i) => <li key={i}>{r}</li>)}</ol>
      <button className="btn wide" data-testid="rules-change" onClick={() => setChanging(true)}>Change them</button>
    </Sheet>
  );
  return (
    <PlanSheet title="Your rules" onClose={onClose}>
      <label className="label" htmlFor="rules">One per line</label>
      <FileBox what="the rules their training plan follows, one a line" id="rules" rows={8} lines value={text} testId="rules-text" onChange={setText} />
      {error}
      <button className="btn primary wide" data-testid="rules-save" onClick={() => { if (lines(text).join("\n") === was.join("\n")) onClose(); else change({ kind: "set_rules", payload: { rules: lines(text) } }, "Rules changed"); }}>Save rules</button>
    </PlanSheet>
  );
}

// ---------------- sessions ----------------
/** A number of times a week, typed in, as the plan keeps it: for two weeks. "2.5" is 5 in two. */
const inTwo = (t: string) => { const n = Number(t.replace(",", ".")); return /^\d+([.,]\d)?$/.test(t.trim()) ? Math.round(n * 2) : NaN; };
/** Change a session's details, or add a new one. Its exercises are edited on its own page. */
export function SessionSheet({ session, onClose }: { session?: PlanSession; onClose: () => void }) {
  const [name, setName] = useState(session?.name || ""), [type, setType] = useState<SessionType>(session?.type || "weights");
  const [mins, setMins] = useState(String(session?.minutes || 45)), [often, setOften] = useState(num((session?.perBlock ?? 2) / 2)), [days, setDays] = useState<number[]>(session?.days || []);
  const [where, setWhere] = useState(session?.where || "");
  const { error, change } = useChange(onClose);
  const whole = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t) : NaN);
  const save = () => {
    const on = days.length < 7 ? [...days].sort() : [];
    if (!session) {
      const key = slug(name, planNow().sessions.map((x) => x.key));
      return change({ kind: "add_session", payload: { session: { key, name: name.trim(), type, minutes: whole(mins), perBlock: inTwo(often), ...(on.length ? { days: on } : {}), ...(where.trim() ? { where: where.trim() } : {}), items: [] } } }, type === "weights" ? "Added. Open it to add exercises." : "Added");
    }
    const f: SessionFields = {};
    if (name.trim() !== session.name) f.name = name.trim();
    if (whole(mins) !== session.minutes) f.minutes = whole(mins);
    if (inTwo(often) !== session.perBlock) f.perBlock = inTwo(often);
    if (on.join() !== (session.days || []).join()) f.days = on;
    if (where.trim() !== (session.where || "")) f.where = where.trim();
    if (Object.keys(f).length) change({ kind: "set_session", payload: { session: session.key, fields: f } }, "Session changed"); else onClose();
  };
  return (
    <PlanSheet title={session ? "Edit " + session.name : "Add a session"} onClose={onClose}>
      <label className="label" htmlFor="ss-name">Name</label>
      <TextBox id="ss-name" value={name} maxLength={60} testId="ss-name" onChange={setName} />
      {!session && <div className="two-by-two"><Choice label="Kind" value={type} options={TYPES} onChange={setType} /></div>}
      <label className="inline"><span>Minutes</span><NumBox className="field num" decimal={false} value={mins} onChange={setMins} testId="ss-minutes" /></label>
      <label className="inline"><span>Times a week<span className="dim">0.5 = every other week, 0 = an extra</span></span><NumBox className="field num" value={often} onChange={setOften} testId="ss-often" /></label>
      <p className="label">Only on these days</p>
      <div className="week" role="group" aria-label="Only on these days">{DAYS.map((d, i) => <button type="button" key={d} aria-pressed={days.includes(i + 1)} onClick={() => setDays(days.includes(i + 1) ? days.filter((x) => x !== i + 1) : [...days, i + 1])}>{d}</button>)}</div>
      <p className="dim">{days.length && days.length < 7 ? "The app won't suggest it on any other day." : "None picked, so it can be any day."}</p>
      <label className="label" htmlFor="ss-where">Where</label>
      <TextBox id="ss-where" value={where} maxLength={60} placeholder="Optional" onChange={setWhere} />
      {error}
      <button className="btn primary wide" onClick={save} data-testid="ss-save">{session ? "Save session" : "Add it"}</button>
      {session && <button className="btn danger wide" data-testid="ss-remove" onClick={() => { if (confirm("Take " + session.name + " out of your plan from today? Everything you've logged stays, and you can undo it.")) { if (change({ kind: "remove_session", payload: { session: session.key } }, "Session taken out")) location.hash = "#/plan"; } }}>Take it out of the plan</button>}
    </PlanSheet>
  );
}

// ---------------- phases ----------------
const NUMBERS = [["kcal", "Calories"], ["protein", "Protein (g)"], ["fat", "Fat (g)"], ["steps", "Steps"], ["target", "Sessions a week"], ["floor", "Minimum a week"]] as const;
const PHASE_WORDS = { kcal: /\b(calories|k?cals?)\b/, protein: /\bprotein\b/, fat: /\bfat\b/, steps: /\bsteps\b/, target: /\b(sessions?|workouts?)\b/, floor: /\b(minimum|least)\b/ };
/** The plan keeps these two for two weeks: see "Monday to Sunday" in lib/plan.ts. */
const TWO = ["target", "floor"];
/** A phase's targets, name and last day. Later phases keep their length and move with it. */
export function PhaseSheet({ phase, onClose }: { phase?: Phase; onClose: () => void }) {
  const today = todayDate(), plan = planNow(), at = phase ? plan.phases.findIndex((f) => f.id === phase.id) : plan.phases.length, last = plan.phases[plan.phases.length - 1];
  const base: Phase = phase || { ...last, id: slug("phase", plan.phases.map((f) => f.id)), name: "", from: addDays(last.to, 1), to: addDays(last.to, 28), aim: "" };
  const [t, setT] = useState<Record<string, string>>(() => Object.fromEntries(NUMBERS.map(([k]) => [k, base[k] == null ? "" : TWO.includes(k) ? num(base[k]! / 2) : String(base[k])])));
  const [name, setName] = useState(base.name), [aim, setAim] = useState(base.aim), [to, setTo] = useState(base.to);
  const { error, act, change } = useChange(onClose);
  const over = base.to < today, shift = daysBetween(base.to, to), later = plan.phases.slice(at + 1);
  const n = (k: string) => (t[k].trim() === "" ? NaN : TWO.includes(k) ? inTwo(t[k]) : Number(t[k].replace(/[,\s]/g, "")));
  /** The whole list again, with everything after this one moved along. */
  const relaid = (mine: Phase[], by: number): Phase[] => [...plan.phases.slice(0, at), ...mine, ...later.map((f) => ({ ...f, from: addDays(f.from, by), to: addDays(f.to, by) }))];
  const save = () => {
    const numbers = Object.fromEntries(NUMBERS.filter(([k]) => k !== "fat" || t.fat.trim()).map(([k]) => [k, n(k)])), changed = Object.fromEntries(Object.entries(numbers).filter(([k, v]) => v !== base[k as keyof Phase]));
    const same = phase && name.trim() === base.name && aim.trim() === base.aim && !shift && (t.fat.trim() !== "" || base.fat == null);
    if (same && !Object.keys(changed).length) return onClose();
    if (same) return change({ kind: "set_phase", payload: { phase: base.id, fields: changed } }, "Targets changed");
    act(() => {
      if (!name.trim()) throw new Error("Give the phase a name.");
      if (Object.values(numbers).some((v) => !Number.isInteger(v))) throw new Error("Targets must be whole numbers.");
      if (to < base.from) throw new Error("It has to end on or after " + dayDate(base.from) + ".");
      const { fat: _fat, ...rest } = base, mine: Phase = { ...rest, ...numbers, name: name.trim(), aim: aim.trim().replace(/\.$/, "") || "Keep going", to };
      return Store.changePlan({ kind: "set_phases", payload: { phases: relaid([mine], shift) } }, today, null);
    }, phase ? "Phase changed" : "Phase added");
  };
  const remove = () => {
    const days = daysBetween(base.from, base.to) + 1;
    if (!confirm("Take " + base.name + " out of your plan?" + (later.length ? " The phases after it move up." : "") + " You can undo it.")) return;
    // A phase you're part-way through ends yesterday instead of vanishing from the past.
    const part = base.from < today ? [{ ...base, to: addDays(today, -1) }] : [];
    act(() => Store.changePlan({ kind: "set_phases", payload: { phases: relaid(part, -(part.length ? daysBetween(today, base.to) + 1 : days)) } }, today, null), "Phase removed");
  };
  const guess = foodTargets({ kcal: n("kcal") || 0, protein: n("protein") || 0 }).fat;
  return (
    <PlanSheet title={phase ? phase.name : "Add a phase"} onClose={onClose}>
      {over ? <p className="dim">{dayDate(base.from)} to {dayDate(base.to)}. {base.aim}. This phase is over.</p> : <>
        <label className="label" htmlFor="ph-name">Name</label>
        <TextBox id="ph-name" value={name} maxLength={40} testId="phase-name" onChange={setName} />
        <label className="label" htmlFor="ph-aim">What it's for</label>
        <TextBox id="ph-aim" value={aim} maxLength={120} onChange={setAim} />
        <label className="inline"><span>Last day<span className="dim">starts {relativeDate(base.from, today)}</span></span><input type="date" className="field date" value={to} min={base.from > today ? base.from : today} data-testid="phase-to" onChange={(e) => setTo(e.target.value || to)} /></label>
        {phase && shift !== 0 && <p className="outcome" role="status">{later.length ? "The phases after it keep their length and move too. " : ""}Your plan would end on {dayDate(addDays(plan.endsOn, shift))}.</p>}
      </>}
      {!over && <SayFields hint="2,400 calories, 160 protein" testId="phase-say" fields={NUMBERS.map(([key, label]) => ({ key, label, words: PHASE_WORDS[key] }))} onFill={(got) => setT({ ...t, ...got })} />}
      {NUMBERS.map(([k, label]) => <label className="inline" key={k}><span>{label}</span><NumInput className="field num" decimal={TWO.includes(k)} value={t[k]} placeholder={k === "fat" ? String(guess) : ""} onChange={(v) => setT({ ...t, [k]: v })} testId={"phase-" + k} /></label>)}
      {error}
      <button className="btn primary wide" onClick={save} disabled={over} data-testid="phase-save">{over ? "This phase is over" : phase ? "Save phase" : "Add it"}</button>
      {phase && !over && plan.phases.length > 1 && <button className="btn danger wide" onClick={remove}>Remove this phase</button>}
    </PlanSheet>
  );
}

// ---------------- a different plan ----------------
/** `files` = already picked, so it goes straight to reading them and showing you the plan. */
export function NewPlanSheet({ files, onClose }: { files?: File[]; onClose: () => void }) {
  const before = Store.earlierPlans(), suggest = startToSuggest(todayDate(), Store.prefs().startedOn, null);
  if (files) return <Sheet title="Your new plan" onClose={onClose}><PlanUpload files={files} suggest={suggest} onDone={onClose} /></Sheet>;
  return (
    <Sheet title="Start a new plan" onClose={onClose}>
      <p>Your current plan stays, so you can go back to it. Everything you've logged stays in History.</p>
      <PlanUpload suggest={suggest} onDone={(p) => p && onClose()} />
      <a className="btn wide" href="#/coach/plan" data-testid="plan-with-coach">Build one with the coach</a>
      <a className="btn quiet wide" href="#/fresh">Erase practice data first</a>
      {before.length > 0 && <><h3>Earlier plans</h3><div className="list">{before.map((p) => (
        <div className="listrow" key={p.id}><span><b>{p.name}</b><span className="dim">{dayDate(p.startsOn)} to {dayDate(p.endsOn)}</span></span>
          <button className="btn small" onClick={() => { if (confirm("Go back to " + p.name + "? " + Store.basePlan()!.name + " stays in this list.")) { Store.loadPlan(p); toast("Back on " + p.name); onClose(); } }}>Use it</button></div>
      ))}</div></>}
    </Sheet>
  );
}
