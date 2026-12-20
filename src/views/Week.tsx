import { useEffect, useState } from "react";
import * as Store from "../data/store";
import { ICONS, NumInput, useStore } from "../components/common";
import { P, SLOTS, TOTAL_WEEKS, phaseById, sid, template, weekData, type Slot } from "../lib/programme";
import { fmtKg, schemeText, targetFor, type Target, type ResolvedSegment } from "../lib/calc";

function segPart(seg: ResolvedSegment) {
  let s = schemeText(seg);
  if (seg.pct != null) s += " @" + seg.pct + "%";
  return s;
}
export function schemeSummary(t: Target | null): string {
  if (!t) return "";
  if (t.isTest) return t.note || "Test day";
  return t.segments.map(segPart).filter(Boolean).join(" → ");
}

export function WeekView() {
  useStore();
  const w = Store.getSettings().currentWeek;
  const wk = weekData(w);
  const ph = phaseById(wk.phase);
  const prog = Store.progress();
  const pct = prog.total ? Math.round(prog.done / prog.total * 100) : 0;

  const jump = () => {
    const v = prompt("Go to week (1–" + TOTAL_WEEKS + "):", String(w));
    if (v == null) return;
    const n = parseInt(v, 10);
    if (!isNaN(n)) Store.setCurrentWeek(n);
  };

  return (
    <div className="view view-week">
      <section className="hero card">
        <div className="hero-top">
          <div>
            <div className="hero-num"><span className="num">{prog.done}</span><span className="den">/ {prog.total}</span></div>
            <div className="hero-label">sessions logged · {pct}%</div>
          </div>
          <div className="hero-badge">{ICONS.bolt()}<span>40-week<br />programme</span></div>
        </div>
        <div className="segbar">
          {P.phases.map((p) => {
            const d = prog.byPhase[p.id];
            const fill = d.total ? (d.done / d.total * 100) : 0;
            return (
              <div className="seg" style={{ flex: p.sessions }} key={p.id}>
                <div className="seg-track"><div className="seg-fill" style={{ width: fill + "%" }} /></div>
                <div className="seg-meta"><span className="seg-name">{p.name}</span><span className="seg-count">{d.done}/{d.total}</span></div>
              </div>
            );
          })}
        </div>
      </section>

      <BodyweightCard />

      <section className="weeknav">
        <button className="wbtn" disabled={w <= 1} aria-label="Previous week" onClick={() => Store.setCurrentWeek(w - 1)}>{ICONS.chevL()}</button>
        <div className="wcenter">
          <button className="wjump" onClick={jump}><span className="wlabel">Week</span> <span className="wnum">{w}</span></button>
          <div className="wsub">{ph.name} · {wk.label}</div>
          <div className="wbadges">
            {wk.isDeload && <span className="badge deload">Deload</span>}
            {wk.isTest && <span className="badge test">Retest 1RM</span>}
            <span className="week-progress">{Store.weekDoneCount(w)}/5 done</span>
          </div>
        </div>
        <button className="wbtn" disabled={w >= TOTAL_WEEKS} aria-label="Next week" onClick={() => Store.setCurrentWeek(w + 1)}>{ICONS.chevR()}</button>
      </section>

      <section className="cards">{SLOTS.map((slot) => <SessionCard key={slot} w={w} slot={slot} />)}</section>
      <p className="footnote">Tick sessions in any order — the counter tracks all 200 regardless of type.</p>
    </div>
  );
}

function SessionCard({ w, slot }: { w: number; slot: Slot }) {
  const wk = weekData(w);
  const tpl = template(wk.phase, slot);
  const id = sid(w, slot);
  const lg = Store.workout(id);
  const done = !!lg?.completed;
  const isCond = !tpl.mainLift;

  let body;
  if (isCond || !tpl.mainLift) {
    const fmtName = tpl.conditioning && tpl.conditioning.formats.length > 1 ? "Format " + (lg?.conditioningFormat || 1) : "Conditioning";
    body = (
      <div className="sc-body cond-body">
        <div className="sc-lift">{fmtName}</div>
        <div className="cond-desc">{tpl.conditioning?.description}</div>
      </div>
    );
  } else {
    const t = targetFor(w, tpl.mainLift, Store.currentOneRepMaxes(), Store.getSettings().roundingKg) as Target;
    const h = t.headline;
    let logged = null;
    if (done) {
      const lw = Store.mainWeight(id);
      if (lw != null) {
        const reps = Store.repsSummary(id);
        logged = <div className="sc-logged">logged {(t.lift.type === "addedload" ? "+" : "") + fmtKg(lw) + "kg"}{reps ? " × " + reps : ""}</div>;
      }
    }
    body = (
      <div className="sc-body">
        <div className="sc-lift">{t.lift.name}</div>
        {h.kind === "test" ? <div className="sc-num test-num">TEST</div>
          : <div className="sc-num">{h.big}{h.unit && <span className="unit">{h.unit}</span>}</div>}
        <div className="sc-scheme">{schemeSummary(t)}</div>
        {logged}
      </div>
    );
  }

  return (
    <button className={"session-card" + (done ? " done" : "") + (isCond ? " cond" : "")} onClick={() => { location.hash = "#/session/" + id; }}>
      <div className="sc-head">
        <span className="slot">{slot}</span>
        <div className="sc-titles"><div className="sc-name">{tpl.name}</div><div className="sc-focus">{tpl.focus}</div></div>
        <span className="sc-status">{done ? <span className="chk">{ICONS.check()}</span> : <span className="dot" />}</span>
      </div>
      {body}
      <span className="sc-go">{ICONS.chevR()}</span>
    </button>
  );
}

/** New in Phase 1: log today's bodyweight. Explicit "Log" button; the box keeps your
    number until the database confirms it. */
function BodyweightCard() {
  useStore();
  const [date, setDate] = useState(Store.todayDate());
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const key = Store.bodyweightSaveKey(date);
  const st = Store.queue.keyState(key);
  const latest = Store.bodyweightEntries().find((b) => Store.queue.keyState(Store.bodyweightSaveKey(b.measuredOn))?.state !== "failed" && b.id);

  // Clear the box only once the database has confirmed this exact entry.
  useEffect(() => {
    if (submitted && submitted === key && st?.state === "saved") { setText(""); setSubmitted(null); }
  }, [submitted, key, st?.state]);

  const log = () => {
    if (!text.trim()) return;
    Store.logBodyweight(date, text);
    setSubmitted(key);
  };
  const failed = st?.state === "failed" && submitted === key;

  return (
    <section className="bw-card card" data-testid="bodyweight-card">
      <div className="bw-head">
        <span className="sb-title">Bodyweight</span>
        <span className="bw-last">{latest ? "last: " + latest.weight + " kg · " + latest.measuredOn : "no entries yet"}</span>
      </div>
      <div className="bw-row">
        <input className="bw-date" type="date" value={date} max={Store.todayDate()} aria-label="Date" onChange={(e) => setDate(e.target.value || Store.todayDate())} />
        <div className="bw-input">
          <NumInput className={"num-input" + (failed ? " fail" : "")} value={text} onChange={setText} placeholder="kg" ariaLabel="Bodyweight in kg" testId="bodyweight-input" />
        </div>
        <button className="btn accent-btn bw-log" data-testid="bodyweight-log" onClick={log} disabled={st?.state === "saving" && submitted === key}>
          {st?.state === "saving" && submitted === key ? "Saving…" : "Log"}
        </button>
      </div>
    </section>
  );
}
