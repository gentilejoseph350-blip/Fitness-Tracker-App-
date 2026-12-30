/* PlanUpload.tsx — a new plan from any file, and a look at it before it takes over.

   A plan file made for this app, or an export with a plan in it, opens right here for free. A
   PDF, Word file, spreadsheet or photo is copied out by Claude first. Either way nothing changes
   until you've seen the plan and tapped "Use this plan". */
import { useEffect, useMemo, useRef, useState } from "react";
import { read } from "../data/coachApi";
import { openImport, planInExport } from "../data/exportImport";
import * as Store from "../data/store";
import { firstDay } from "../data/figures";
import { ICONS, toast } from "./common";
import { NumBox } from "./Mic";
import { Fact, PhaseTrack, TYPE_ICON } from "./Widgets";
import { dayDate, isDate, todayDate } from "../lib/dates";
import { ACCEPT, bytesIn, isKnown, lettersIn, MOST_BYTES, MOST_PAPER, openFile, type Paper } from "../lib/files";
import { aWeek, goalWeight, oftenText, parsePlanFile, phaseFrom, phaseWeeks, planProblem, programme, restarted, schemeText, type Plan } from "../lib/plan";
import { buildPlan, specProblem } from "../lib/planBuild";
import { draftOf, NEEDS, type PlanRead, type Typed } from "../lib/planRead";

const n0 = (n: number) => n.toLocaleString("en-GB");
/** One value, and where it changes: "2,500", "2,400 from 1 Mar". */
function over(plan: Plan, get: (f: Plan["phases"][number]) => string) {
  const first = get(plan.phases[0]), next = plan.phases.find((f) => get(f) !== first);
  return { value: first, note: next ? get(next) + " from " + dayDate(next.from).replace(/^\w+ /, "") : undefined };
}
/** What a plan asks for, in boxes. */
export function PlanFacts({ plan }: { plan: Plan }) {
  const kcal = over(plan, (f) => n0(f.kcal)), protein = over(plan, (f) => f.protein + " g"), steps = over(plan, (f) => n0(f.steps)), often = over(plan, (f) => aWeek(f.target)), kg = goalWeight(plan);
  return (
    <div className="facts">
      <Fact area="food" icon="flame" name="Calories" {...kcal} /><Fact area="food" icon="food" name="Protein" {...protein} /><Fact area="train" icon="steps" name="Steps" {...steps} />
      <Fact area="train" icon="weights" name="Sessions" value={often.value} note={often.note || "a week"} /><Fact area="body" icon="goal" name="Goal" value={kg ? kg + " kg" : "—"} note={kg ? undefined : "no weight set"} /><Fact area="body" icon="ruler" name="Check-ins" value={plan.checkins.length} note={plan.checkins[0] && "first " + dayDate(plan.checkins[0].date).replace(/^\w+ /, "")} />
    </div>
  );
}
/** Its sessions, one line each, with what's in them a tap away. */
export function PlanSessions({ plan }: { plan: Plan }) {
  return <ul className="sessionlist in-train">{plan.sessions.map((s) => {
    const items = s.items.length ? s.items : s.stages?.[0]?.items || [], line = <><span className="chip">{ICONS[TYPE_ICON[s.type]]()}</span><span><b>{s.name}</b><span className="dim">{oftenText(s.perBlock)}, {s.minutes} min</span></span></>;
    return <li key={s.key}>{items.length ? <details><summary>{line}</summary><ul className="preview">{items.map((i) => <li key={i.id}><span>{i.name}</span><span>{schemeText(i)}</span></li>)}</ul></details> : <div className="summary">{line}</div>}</li>;
  })}</ul>;
}

/** The plan, before it's yours. `from` = the first day it's allowed to begin (day one of a fresh
    start). `copied` = Claude copied it out of a document, with these things to know about it. */
export function PlanPreview({ plan: own, from, copied, onUse, onCancel }: { plan: Plan; from?: string; copied?: string[]; onUse: (p: Plan) => void; onCancel?: () => void }) {
  const today = todayDate(), late = !!from && own.startsOn < from, [id] = useState(() => crypto.randomUUID());
  const [start, setStart] = useState(late ? from : own.startsOn), [phase, setPhase] = useState((late ? phaseFrom(own, from) : own.phases[0]).id);
  const plan = useMemo(() => (start === own.startsOn && phase === own.phases[0].id ? own : restarted(own, phase, start, id)), [own, start, phase, id]), problem = planProblem(plan), at = programme(plan, today);
  // Anything logged before its first day belongs to whatever came before, unless you say otherwise.
  const before = from ? null : ((d) => (d && d < plan.startsOn ? d : null))(firstDay()), [count, setCount] = useState(true), have = Store.basePlan();
  const use = () => {
    Store.loadPlan(plan);
    if (from) Store.setPrefs({ startedOn: plan.startsOn < from ? plan.startsOn : from }); else if (before && count && plan.startsOn >= today) Store.setPrefs({ startedOn: plan.startsOn });
    onUse(plan);
  };
  return (
    <div className="preplan" data-testid="plan-ready">
      <div><h3 className="big">{plan.name}</h3><p className="dim">{at.weeks} {at.weeks === 1 ? "week" : "weeks"}, {dayDate(plan.startsOn)} to {dayDate(plan.endsOn)}. {at.state === "on" ? "You'd be in " + at.text.toLowerCase() + "." : ""}</p></div>
      <PhaseTrack plan={plan} today={today} testId="preview-track" />
      <ul className="legs">{plan.phases.map((f) => <li key={f.id}><b>{f.name}</b><span>{phaseWeeks(plan, f)}</span></li>)}</ul>
      <PlanFacts plan={plan} />
      <PlanSessions plan={plan} />
      <div className="startpick">
        <label className="inline"><span>Starts on</span><input type="date" className="field date" value={start} data-testid="plan-start" onChange={(e) => { if (isDate(e.target.value)) setStart(e.target.value); }} /></label>
        {own.phases.length > 1 && <label className="inline"><span>Begins with</span><select className="field" value={phase} data-testid="plan-phase" onChange={(e) => setPhase(e.target.value)}>{own.phases.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
      </div>
      {copied && <div className="outcome" data-testid="plan-copied"><p><b>Copied from your file by Claude.</b> Check it before you use it.</p>{copied.length > 0 && <ul className="saylist">{copied.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
      {before && plan.startsOn >= today && <label className="inline"><span>Count progress from {dayDate(plan.startsOn)}<span className="dim">What you've logged before then stays in History.</span></span><button type="button" role="switch" className="switch" aria-checked={count} aria-label="Count progress from the new plan's first day" onClick={() => setCount(!count)} /></label>}
      {problem && <p className="outcome bad" role="alert">{problem}</p>}
      <p className="dim">{!have ? "" : have.id === plan.id ? "This is the plan you already have. Using it again puts the original back, with your changes still on top." : "It takes over from " + have.name + ", which stays under Earlier plans."}</p>
      <div className="row"><button type="button" className="btn primary" disabled={!!problem} data-testid="plan-load" onClick={use}>Use this plan</button>{onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}</div>
    </div>
  );
}

type Got = { plan: Plan } | { read: PlanRead };
/** Pick a file, or `files` if they've already been picked. `from` is for a fresh start: see PlanPreview. */
export function PlanUpload({ files, from, suggest, onDone, quiet }: { files?: File[]; from?: string; /** When to begin if the file doesn't say. */ suggest?: string; onDone?: (p: Plan | null) => void; quiet?: boolean }) {
  const input = useRef<HTMLInputElement>(null), here = useRef(true), [got, setGot] = useState<Got | null>(null), [busy, setBusy] = useState(""), [error, setError] = useState<string | null>(null), [typed, setTyped] = useState<Record<string, string>>({}), [id] = useState(() => crypto.randomUUID());
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const open = async (picked: File[]) => {
    if (!picked.length) return;
    setError(null); setGot(null); setTyped({}); setBusy("Opening it…");
    try {
      const papers: Paper[] = [];
      let plan: Plan | null = null;
      for (const f of picked.slice(0, 4)) {
        const x = await openFile(f);
        if (!isKnown(x)) { if (/\.json$/i.test(f.name)) throw new Error("That isn't a FAT2FIT plan file."); papers.push(x); continue; }
        if (x.kind === "plan") plan = parsePlanFile(await f.text());
        else if (x.kind === "export") { plan = planInExport((await openImport(f)).data); if (!plan) throw new Error("There's no training plan in that export."); }
        else throw new Error("That's " + (x.kind === "diary" ? "a food diary" : "body scan results") + ", not a training plan.");
      }
      for (const p of papers) if (p.url) URL.revokeObjectURL(p.url);
      if (plan) setGot({ plan });
      else {
        if (bytesIn(papers) > MOST_BYTES || lettersIn(papers) > MOST_PAPER) throw new Error("That's too much to read in one go. Send fewer pages, or only the part with the plan.");
        setBusy("Reading your plan. This can take a minute…");
        const out = await read("plan", papers.flatMap((p) => p.blob || []), "Today is " + todayDate() + ".", papers.map((p) => p.text || "").filter(Boolean).join("\n\n"));
        if (!out.found || !out.sessions?.length || !out.phases?.length) throw new Error("There was no training plan in that. Try another file, or build one with the coach.");
        if (here.current) setGot({ read: out });
      }
    } catch (e) { if (here.current) setError((e as Error).message); }
    if (here.current) setBusy("");
  };
  useEffect(() => { if (files) void open(files); }, []);
  const draft = got && "read" in got ? draftOf(got.read, suggest || from || todayDate(), Store.planOn(todayDate()), Object.fromEntries(NEEDS.flatMap((n) => { const v = Number((typed[n.key] || "").replace(/[,\s]/g, "")); return v >= n.least && v <= n.most ? [[n.key, Math.round(v)]] : []; })) as Typed) : null;
  const wants = got && "read" in got ? draftOf(got.read, suggest || from || todayDate(), Store.planOn(todayDate())).needs : [], wrong = draft && !draft.needs.length ? specProblem(draft.spec, todayDate(), true) : null;
  const built = useMemo(() => (draft && !draft.needs.length && !wrong ? buildPlan(draft.spec, id) : null), [JSON.stringify(draft?.spec), wrong, id]), plan = got && "plan" in got ? got.plan : built;
  const stop = () => { setGot(null); setError(null); onDone?.(null); };
  return (
    <div className="upload">
      {wants.length > 0 && <div className="outcome" data-testid="plan-needs"><p><b>Your file doesn't say {wants.length === 1 ? "this" : "these"}.</b> Fill {wants.length === 1 ? "it" : "them"} in to finish the plan.</p>
        {NEEDS.filter((n) => wants.includes(n.key)).map((n) => <label className="inline" key={n.key}><span>{n.name}</span><NumBox className="field num" decimal={false} value={typed[n.key] || ""} onChange={(v) => setTyped({ ...typed, [n.key]: v })} testId={"need-" + n.key} /></label>)}
        {!plan && <button type="button" className="btn" onClick={stop}>Cancel</button>}</div>}
      {wrong && <p className="outcome bad" role="alert">{wrong} Change it in your file and try again, or build it with the coach.</p>}
      {plan && <PlanPreview key={plan.id + plan.startsOn} plan={plan} from={from} copied={draft?.says} onCancel={stop} onUse={(p) => { setGot(null); toast("Plan loaded"); onDone?.(p); }} />}
      {!got && <><button type="button" className={"btn wide withicon" + (quiet ? "" : " primary")} disabled={!!busy} data-testid="plan-pick" onClick={() => input.current?.click()}>{!busy && ICONS.upload()}{busy || "Upload a plan"}</button>
        <p className="dim below">A PDF, Word or Excel file, photos of it, or a FAT2FIT plan or export. You'll see it before it's used.</p></>}
      {error && <p className="outcome bad" role="alert">{error}</p>}
      <input ref={input} type="file" accept={ACCEPT} multiple hidden data-testid="plan-file" onChange={(e) => { const list = [...(e.target.files || [])]; e.target.value = ""; void open(list); }} />
    </div>
  );
}
