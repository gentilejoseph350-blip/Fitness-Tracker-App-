/* Loads a plan from a private file. The plan never lives in this (public) code. */
import { useEffect, useRef, useState } from "react";
import * as Store from "../data/store";
import { parsePlanFile, type Plan } from "../lib/plan";
import { dayDate } from "../lib/dates";

/** `file` = one that's already been picked, such as in the coach's chat. */
export function PlanLoader({ file, onDone }: { file?: File; onDone?: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<Plan | null>(null);
  const read = async (f: File | undefined) => {
    setError(null); setReady(null);
    if (!f) return;
    try { setReady(parsePlanFile(await f.text())); } catch (e) { setError((e as Error).message); }
  };
  useEffect(() => { void read(file); }, [file]);
  const have = Store.basePlan(), done = () => { setReady(null); onDone?.(); };
  return (
    <div>
      {ready ? (
        <div className="outcome" data-testid="plan-ready">
          <p><b>{ready.name}</b>, {dayDate(ready.startsOn)} to {dayDate(ready.endsOn)}: {ready.phases.length} phases, {ready.sessions.length} sessions.</p>
          {have && <p>{have.id === ready.id ? "This is the plan you already have. Loading it again puts the original back; your changes and undos still apply on top." : "This becomes your plan. " + have.name + " and everything logged on it stays in History."}</p>}
          <div className="row"><button className="btn primary" onClick={() => { Store.loadPlan(ready); done(); }} data-testid="plan-load">Use this plan</button><button className="btn" onClick={done}>Cancel</button></div>
        </div>
      ) : <><button className="btn wide" onClick={() => ref.current?.click()}>{have ? "Load a different plan file" : "Choose your plan file"}</button>
        <p className="dim below">Got a plan as a photo, PDF or spreadsheet? Send it to the coach with the paperclip.</p></>}
      {error && <p className="outcome bad" role="alert">{error}</p>}
      <input ref={ref} type="file" accept="application/json,.json" hidden data-testid="plan-file" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
    </div>
  );
}
