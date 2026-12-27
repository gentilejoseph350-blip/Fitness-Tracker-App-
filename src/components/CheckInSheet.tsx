/* Fill in a check-in result: body scan, row, swim test or blood pressure. */
import { useState } from "react";
import * as Store from "../data/store";
import { Choice, Sheet } from "./common";
import { UpdateNeeded } from "./UpdateNeeded";
import { CHECKS, KINDS, PRESSURE_ADVICE, pressureLevel, readResult, resultText, type CheckKind } from "../lib/checkins";
import { todayDate } from "../lib/dates";

export function PressureAdvice({ systolic, diastolic }: { systolic: number; diastolic: number }) {
  const level = pressureLevel(systolic, diastolic), lines = PRESSURE_ADVICE[level];
  if (!lines.length) return null;
  return <div className={"outcome" + (level === "low" ? "" : " bad")} role="alert" data-testid="bp-advice">{lines.map((l) => <p key={l}>{l}</p>)}</div>;
}

export function CheckInSheet({ kind: start, onClose }: { kind?: CheckKind; onClose: () => void }) {
  const today = todayDate();
  const [kind, setKind] = useState<CheckKind>(start || "body_scan");
  const [date, setDate] = useState(today);
  const [typed, setTyped] = useState<Record<string, string>>(kind === "row" ? { metres: "2000" } : {});
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState<Record<string, number> | null>(null);
  const c = CHECKS[kind];
  const choose = (k: CheckKind) => { setKind(k); setTyped(k === "row" ? { metres: "2000" } : {}); setProblem(null); };
  const save = () => {
    const r = readResult(kind, typed);
    if ("problem" in r) { setProblem(r.problem); return; }
    Store.addCheckResult(kind, date, r.result, note);
    setSaved(r.result);
  };

  if (Store.needsStage1()) return <Sheet title="Check-in result" onClose={onClose}><UpdateNeeded /></Sheet>;
  if (saved) return (
    <Sheet title={c.name} onClose={onClose}>
      <p className="bignum">{resultText({ kind, result: saved })}</p>
      {kind === "blood_pressure" && <PressureAdvice systolic={saved.systolic} diastolic={saved.diastolic} />}
      <button className="btn primary wide" data-testid="check-close" onClick={onClose}>Done</button>
      <button className="btn quiet wide" onClick={() => { setSaved(null); setTyped(kind === "row" ? { metres: "2000" } : {}); setNote(""); }}>Add another</button>
    </Sheet>
  );
  return (
    <Sheet title={start ? c.name : "Check-in result"} onClose={onClose}>
      {!start && <div className="two-by-two"><Choice label="What did you measure?" value={kind} options={KINDS.map((k) => ({ v: k, text: CHECKS[k].name }))} onChange={choose} /></div>}
      <p className="dim">{c.hint}</p>
      {c.fields.map((f) => (
        <label className="inline" key={kind + f.key}><span>{f.label}<span className="dim">{f.unit}{f.optional && ", optional"}</span></span>
          <input className="field num" inputMode={f.time ? "text" : f.whole ? "numeric" : "decimal"} autoComplete="off" placeholder={f.time ? "7:42" : ""} value={typed[f.key] || ""} data-testid={"check-" + f.key} onChange={(e) => { setTyped({ ...typed, [f.key]: e.target.value }); setProblem(null); }} /></label>
      ))}
      <label className="label" htmlFor="check-date">Date</label>
      <input id="check-date" type="date" className="field" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
      <label className="label" htmlFor="check-note">Note</label>
      <input id="check-note" className="field" maxLength={300} autoComplete="off" value={note} placeholder={kind === "blood_pressure" ? "Morning or evening, seated" : "Optional"} onChange={(e) => setNote(e.target.value)} />
      {problem && <p className="outcome bad" role="alert">{problem}</p>}
      <button className="btn primary wide" data-testid="check-save" onClick={save}>Save</button>
    </Sheet>
  );
}
