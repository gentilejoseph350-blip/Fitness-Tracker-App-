import * as Store from "../data/store";
import { ICONS, NumInput, toast, useStore } from "../components/common";
import { parseSid, phaseById, template, weekData, type Template } from "../lib/programme";
import { LIFT_NAME, accessoryEstimate, fmtKg, perSetTargets, schemeText, targetFor, type Target } from "../lib/calc";
import { schemeSummary } from "./Week";

export function SessionView({ id }: { id: string }) {
  useStore();
  const p = parseSid(id);
  if (!p) { location.hash = "#/week"; return null; }
  const { week: w, slot } = p;
  const wk = weekData(w);
  const ph = phaseById(wk.phase);
  const tpl = template(wk.phase, slot);
  const lg = Store.workout(id);
  const done = !!lg?.completed;
  const notesKey = "workout:" + id;

  const toggleDone = () => {
    Store.setDone(id, !done);
    if (!done) { toast("Session complete 💪 — saving…"); location.hash = "#/week"; }
  };

  return (
    <div className="view view-session">
      <header className="detail-head">
        <button className="iconbtn" aria-label="Back" onClick={() => (history.length > 1 ? history.back() : (location.hash = "#/week"))}>{ICONS.back()}</button>
        <div className="dh-title">
          <div className="dh-week">Week {w} · {ph.name}</div>
          <div className="dh-name"><span className="slot small">{slot}</span>{tpl.name}</div>
        </div>
      </header>
      <div className="detail-scroll">
        {tpl.mainLift ? <LiftDetail id={id} w={w} tpl={tpl} /> : <CondDetail id={id} tpl={tpl} />}
        <Accessories id={id} w={w} tpl={tpl} />
        <div className="notes-block card">
          <label className="fld-label" htmlFor="notes">Notes <span className="muted">— how it felt, RPE, anything worth remembering</span></label>
          <textarea id="notes" className={"notes" + (Store.queue.keyState(notesKey)?.state === "failed" ? " fail" : "")} rows={3}
            placeholder="e.g. felt strong, RPE 8, last set grindy…" value={lg?.notes || ""}
            data-testid="notes" onChange={(e) => Store.setNotes(id, e.target.value)} />
        </div>
      </div>
      <div className="cta-bar">
        <button className={"cta " + (done ? "cta-undo" : "cta-done")} data-testid="toggle-done" onClick={toggleDone}>
          {done ? "Mark not done" : <><span className="cta-chk">{ICONS.check()}</span> Complete session</>}
        </button>
      </div>
    </div>
  );
}

function LiftDetail({ id, w, tpl }: { id: string; w: number; tpl: Template }) {
  const lift = tpl.mainLift!;
  const wk = weekData(w);
  const orm = Store.currentOneRepMaxes();
  const t = targetFor(w, lift, orm, Store.getSettings().roundingKg) as Target;
  const addedload = t.lift.type === "addedload";

  const badges = (
    <div className="badges">
      {wk.isDeload && <span className="badge deload">Deload</span>}
      {wk.isTest && <span className="badge test">Retest week</span>}
      {t.computed && <span className="badge calc">auto from 1RM</span>}
      {t.note && !t.isTest && <span className="badge note">{t.note}</span>}
    </div>
  );

  if (t.isTest) {
    const ts = Store.testSet(id, lift);
    const testKey = Store.setSaveKey(id, "test", LIFT_NAME[lift], 0);
    const save1rm = () => {
      const kg = Number((ts?.weight || "").replace(",", "."));
      if (!ts || !isFinite(kg) || kg <= 0) { toast("Enter a tested weight first"); return; }
      Store.saveOneRepMax(lift, kg, "retest");
      toast(t.lift.name + " 1RM → " + fmtKg(kg) + " kg — saving…");
    };
    return (
      <>
        {badges}
        <div className="target-panel test card">
          <div className="tp-lift">{t.lift.name}</div>
          <div className="tp-test">1RM TEST</div>
          <p className="tp-testcopy">Work up to a new max, then bank it — it re-drives every calculated weight from here.</p>
          <div className="testrow">
            <div className="fld"><label className="fld-label">Tested {addedload ? "added load" : "weight"} (kg)</label>
              <NumInput className="num-input" value={ts?.weight || ""} placeholder="0" saveKeys={[testKey]}
                onChange={(v) => Store.setTestValue(id, lift, "weight", v)} /></div>
            <div className="fld"><label className="fld-label">Reps</label>
              <NumInput className="num-input" decimal={false} value={ts?.reps || ""} placeholder="1" saveKeys={[testKey]}
                onChange={(v) => Store.setTestValue(id, lift, "reps", v)} /></div>
          </div>
          <button className="set1rm" onClick={save1rm}>Save tested weight as new {t.lift.name} 1RM</button>
          <div className="cur1rm">Current 1RM: <b>{fmtKg(orm[lift])} kg</b></div>
        </div>
      </>
    );
  }

  const h = t.headline;
  const pst = perSetTargets(t);
  return (
    <>
      {badges}
      <div className="target-panel card">
        <div className="tp-lift">{t.lift.name}</div>
        <div className="tp-num">{h.big}{h.unit && <span className="unit">{h.unit}</span>}</div>
        <div className="tp-scheme">{schemeSummary(t)}</div>
      </div>
      <div className="log-form card">
        <div className="lf-title">Log your sets <span className="muted">— the grey number is the target; type what you actually lifted. Never changes your 1RM.</span></div>
        {pst.rows.map((r) => {
          const segTitle = r.label === "top" ? "Top set" : r.label === "backoff" ? "Back-off" : "Working sets";
          const keys: string[] = [];
          for (let i = r.start; i < r.start + r.count; i++) keys.push(Store.setSaveKey(id, "main", LIFT_NAME[lift], i));
          return (
            <div className="setseg" key={r.segIndex}>
              <div className="setseg-top">
                <div className="setseg-meta">
                  <span className="setseg-title">{segTitle}</span>
                  <span className="setseg-scheme">{schemeText({ sets: r.count, reps: r.reps })}{r.pct != null ? " @" + r.pct + "%" : ""}{r.rangeText ? " · " + r.rangeText : ""}</span>
                </div>
                <div className="setseg-wt">
                  {r.addedload && <span className="wpfx">BW +</span>}
                  <NumInput className="w-input" value={Store.segmentWeightText(id, lift, r.start, r.count)}
                    placeholder={r.kg != null ? fmtKg(r.kg) : "0"} saveKeys={keys} ariaLabel={segTitle + " weight (kg)"}
                    testId={"seg-weight-" + r.segIndex}
                    onChange={(v) => Store.setSegmentWeight(id, lift, r.segIndex, r.start, r.count, v)} />
                  <span className="wunit">kg</span>
                </div>
              </div>
              <div className="reprow"><span className="reprow-label">reps done</span><div className="repboxes">
                {keys.map((k, i) => {
                  const gidx = r.start + i;
                  return (
                    <label className="repbox" key={k}><span className="repbox-n">{i + 1}</span>
                      <NumInput className="rep-input" decimal={false} value={Store.mainSet(id, lift, gidx)?.reps || ""}
                        placeholder={r.reps || ""} saveKeys={[k]} ariaLabel={segTitle + " set " + (i + 1) + " reps"}
                        testId={"reps-" + gidx}
                        onChange={(v) => Store.setMainSetReps(id, lift, r.segIndex, gidx, v)} />
                    </label>
                  );
                })}
              </div></div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function CondDetail({ id, tpl }: { id: string; tpl: Template }) {
  const c = tpl.conditioning!;
  const current = Store.workout(id)?.conditioningFormat || 1;
  return (
    <>
      <div className="badges"><span className="badge cond">Conditioning · no main lift</span></div>
      <div className="target-panel cond card">
        <div className="tp-lift">Athletic Conditioning</div>
        <div className="cond-big">{c.description}</div>
        {c.formats.length > 1 && (
          <div className="fmt-toggle">
            {c.formats.map((_f, i) => (
              <button key={i} className={"fmt" + (current === i + 1 ? " active" : "")} onClick={() => Store.setConditioningFormat(id, i + 1)}>Format {i + 1}</button>
            ))}
          </div>
        )}
        <div className="fmt-list">
          {c.formats.map((f, i) => (
            <div key={i} className={"fmt-desc" + (c.formats.length === 1 || current === i + 1 ? " active" : "")}>
              {c.formats.length > 1 && <span className="fmt-n">F{i + 1}</span>} {f}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function Accessories({ id, w, tpl }: { id: string; w: number; tpl: Template }) {
  if (!tpl.accessories || !tpl.accessories.length) return null;
  const orm = Store.currentOneRepMaxes();
  return (
    <div className="acc-block card">
      <div className="acc-title">Accessories <span className="muted">— tick when done · weights are estimates, adjust to what you use</span></div>
      {tpl.accessories.map((a) => {
        const e = Store.accessory(id, a.name);
        const checked = !!e?.done;
        const est = accessoryEstimate(a.name, w, orm);
        const key = Store.setSaveKey(id, "accessory", a.name, 0);
        return (
          <div className={"acc-row" + (checked ? " checked" : "")} key={a.name}>
            <button className="acc-tick" aria-label={"Toggle " + a.name} onClick={() => Store.toggleAccessory(id, a.name)}>
              <span className={"acc-box" + (Store.queue.keyState(key)?.state === "failed" ? " fail" : "")}>{checked ? ICONS.check() : null}</span>
            </button>
            <div className="acc-main">
              <span className="acc-name">{a.name}</span>
              <span className="acc-scheme">{a.scheme} · <span className="acc-est">
                {est.kind === "weight" ? "~" + fmtKg(est.kg) + "kg" + (est.perHand ? "/hand" : "") : est.kind === "bw" ? "bodyweight" : "explosive"}
              </span></span>
            </div>
            {est.kind === "weight"
              ? <div className="acc-wt"><NumInput className="accw-input" value={e?.weight || ""} placeholder={fmtKg(est.kg)} saveKeys={[key]}
                  ariaLabel={a.name + " weight (kg)"} onChange={(v) => Store.setAccessoryWeight(id, a.name, v)} /><span className="accw-unit">kg</span></div>
              : <span className="acc-kindtag">{est.kind === "bw" ? "BW" : "◇"}</span>}
          </div>
        );
      })}
    </div>
  );
}
