/* Fill in a check-in result: body scan, row, swim test, blood pressure or sleep. Any of them can
   be read off a photo, a screenshot or a PDF (or an InBody file), and you check it before it saves. */
import { useEffect, useRef, useState } from "react";
import * as Store from "../data/store";
import { read } from "../data/coachApi";
import { Choice, ICONS, Sheet } from "./common";
import { SayFields, TextBox } from "./Mic";
import { UpdateNeeded } from "./UpdateNeeded";
import { spokenFields, spokenHours } from "../lib/spoken";
import { readScanCsv, scanDoubt, typedFrom, type ScanRow } from "../lib/bodyscan";
import { CHECKS, KINDS, PRESSURE_ADVICE, pressureLevel, readResult, resultText, timeText, type CheckKind } from "../lib/checkins";
import { dayDate, isDate, todayDate } from "../lib/dates";
import { shrink } from "../lib/image";

export function PressureAdvice({ systolic, diastolic }: { systolic: number; diastolic: number }) {
  const level = pressureLevel(systolic, diastolic), lines = PRESSURE_ADVICE[level];
  if (!lines.length) return null;
  return <div className={"outcome" + (level === "low" ? "" : " bad")} role="alert" data-testid="bp-advice">{lines.map((l) => <p key={l}>{l}</p>)}</div>;
}

/** What each figure is called out loud. A blood pressure is just said in order: "120 over 80, 62". */
const NEVER = /(?!)/, WORDS: Record<string, RegExp> = { weight_kg: /\bweigh[ts]?\b/, body_fat_pct: /\bbody fat\b(?! mass)|\bpercent\b/, muscle_kg: /\bmuscle\b/, fat_kg: /\bfat mass\b/, score: /\bscore\b/, visceral_level: /\bvisceral\b/, bmr_kcal: /\b(at rest|metabolic|bmr)\b/, bmi: /\bbmi\b/, waist_hip: /\bwaist\b/, water_l: /\bwater\b/, protein_kg: /\bprotein\b/, mineral_kg: /\bminerals?\b/, metres: /\b(met(re|er)s?|distance)\b/, seconds: /\btime\b/ };
const HINTS: Record<CheckKind, string> = { body_scan: "weight 82.4, body fat 22, muscle 36", row: "2000 metres in 7 minutes 42", swim_test: "200 metres", blood_pressure: "120 over 80, pulse 62", sleep: "7 and a half hours" };
/** Sleep is said as hours and minutes, and goes in one box. */
const slept: typeof spokenFields = (heard) => { const h = spokenHours(heard); return (h ? { hours: h } : {}) as Record<string, string>; };
/** What to look for on a photo of anything but a scan. */
const WANTED: Record<CheckKind, string> = { body_scan: "", row: "a row, as distance and time", swim_test: "a swim, as how far without stopping and the time", blood_pressure: "a blood pressure reading", sleep: "one night's sleep, as hours asleep" };
const blank = (k: CheckKind): Record<string, string> => (k === "row" ? { metres: "2000" } : {});
const PDF_LIMIT = 3.1e6;

/** `file` = one that's already been picked, such as in the coach's chat. */
export function CheckInSheet({ kind: start, file: given, onClose }: { kind?: CheckKind; file?: File; onClose: () => void }) {
  const today = todayDate();
  const [kind, setKind] = useState<CheckKind>(start || "body_scan"), [date, setDate] = useState(today), [typed, setTyped] = useState(blank(kind)), [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null), [saved, setSaved] = useState<Record<string, number> | null>(null);
  const [busy, setBusy] = useState(false), [from, setFrom] = useState(""), [many, setMany] = useState<ScanRow[] | null>(null), [weigh, setWeigh] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  const c = CHECKS[kind], scan = kind === "body_scan";
  const choose = (k: CheckKind) => { setKind(k); setTyped(blank(k)); setProblem(null); setFrom(""); };
  const now = readResult(kind, typed), doubt = scan && "result" in now ? scanDoubt(now.result) : null;
  const already = scan && Store.checkResults(kind, true).some((x) => x.date === date);
  const canWeigh = scan && !!typed.weight_kg?.trim() && !Store.weighIns(true).some((w) => w.date === date);
  const save = () => {
    if ("problem" in now) { setProblem(now.problem); return; }
    Store.addCheckResult(kind, date, now.result, note);
    if (canWeigh && weigh && now.result.weight_kg) Store.logBodyweight(date, String(now.result.weight_kg));
    setSaved(now.result);
  };
  const fill = (s: ScanRow, words: string) => { setTyped(typedFrom(s.result)); setDate(s.date); setFrom(words); setMany(null); };
  const open = async (f: File | undefined) => {
    if (!f) return;
    setProblem(null); setBusy(true);
    try {
      const pdf = /pdf/i.test(f.type) || /\.pdf$/i.test(f.name);
      if (!pdf && (/csv|comma|excel|text\/plain/i.test(f.type) || /\.(csv|txt)$/i.test(f.name))) {
        const { scans, skipped, converted } = readScanCsv(await f.text()), words = (converted ? "The weights were in pounds, so they've been converted. " : "") + (skipped ? skipped + (skipped === 1 ? " row" : " rows") + " couldn't be read. " : "");
        if (scans.length === 1) fill(scans[0], "Read from the file. " + words + "Check it, then save."); else { setMany(scans); setFrom(words); }
        return;
      }
      if (pdf && f.size > PDF_LIMIT) throw new Error("That PDF is over 3 MB, which is too big to send. Take a photo of the sheet instead.");
      const blob = pdf ? f.slice(0, f.size, "application/pdf") : (await shrink(f, 1600, 0.85)).blob, r = scan ? await read("scan", [blob]) : await read("result", [blob], WANTED[kind]);
      const got = scan ? typedFrom(r) : Object.fromEntries(c.fields.flatMap((x) => { const n = r[x.key]; return typeof n === "number" && isFinite(n) && n > 0 ? [[x.key, x.time ? timeText(n) : String(Math.round(x.whole ? n : n * 100) / (x.whole ? 1 : 100))]] : []; }));
      if (!r.found || !Object.keys(got).length) throw new Error(scan ? "No body scan figures could be read from that. Try a sharper photo with the whole sheet in it, or type them in." : "There's no " + c.name.toLowerCase() + " in that photo that could be read. Try a sharper one, or type it in.");
      setTyped(got);
      const day = isDate(r.date) && r.date <= today ? r.date : null;
      if (day) setDate(day);
      setFrom("Read from your " + (pdf ? "PDF" : "photo") + ". Check every number against " + (scan ? "the sheet" : "it") + " before you save." + (r.converted ? " It was in pounds, so the weights have been converted." : "") + (day ? "" : " The date couldn't be read, so check that too."));
    } catch (e) { setProblem((e as Error).message); } finally { setBusy(false); }
  };
  useEffect(() => { void open(given); }, [given]);

  if (Store.needsStage1()) return <Sheet title="Check-in result" onClose={onClose}><UpdateNeeded /></Sheet>;
  if (many) return <ManyScans scans={many} words={from} onClose={onClose} />;
  if (saved) return (
    <Sheet title={c.name} onClose={onClose}>
      <p className={scan ? "" : "bignum"}>{resultText({ kind, result: saved })}</p>
      {kind === "blood_pressure" && <PressureAdvice systolic={saved.systolic} diastolic={saved.diastolic} />}
      <button className="btn primary wide" data-testid="check-close" onClick={onClose}>Done</button>
      <button className="btn quiet wide" onClick={() => { setSaved(null); setTyped(blank(kind)); setNote(""); setFrom(""); }}>Add another</button>
    </Sheet>
  );
  const field = (f: (typeof c.fields)[number]) => (
    <label className="inline" key={kind + f.key}><span>{f.label}<span className="dim">{[f.unit, f.optional && !scan && "optional"].filter(Boolean).join(", ")}</span></span>
      <input className="field num" inputMode={f.time ? "text" : f.whole ? "numeric" : "decimal"} autoComplete="off" placeholder={f.time ? "7:42" : ""} value={typed[f.key] || ""} data-testid={"check-" + f.key} onChange={(e) => { setTyped({ ...typed, [f.key]: e.target.value }); setProblem(null); }} /></label>
  );
  const more = c.fields.filter((f) => f.more && !f.limb), limbs = c.fields.filter((f) => f.limb), filled = (of: typeof more) => { const n = of.filter((f) => typed[f.key]?.trim()).length; return n > 0 && " (" + n + ")"; };
  return (
    <Sheet title={start ? c.name : "Check-in result"} onClose={onClose}>
      {!start && <div className="two-by-two"><Choice label="What did you measure?" value={kind} options={KINDS.map((k) => ({ v: k, text: CHECKS[k].name }))} onChange={choose} /></div>}
      <input ref={file} type="file" accept={"image/*,application/pdf,.pdf" + (scan ? ",.csv,text/csv" : "")} hidden data-testid="scan-file" onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} />
      <button className={"btn wide withicon center" + (from || !scan ? "" : " primary")} disabled={busy} data-testid="scan-read" onClick={() => file.current?.click()}>{ICONS.camera()}{busy ? "Reading…" : from ? "Read a different one" : scan ? "Read it from a photo, PDF or CSV" : "Read it from a photo"}</button>
      {from ? <p className="outcome" role="status" data-testid="scan-from">{from}</p> : <p className="dim">{scan ? "Or type the figures in. Leave out any the sheet doesn't show. A photo or PDF goes to Claude to be read and isn't kept." : c.hint}</p>}
      <SayFields key={kind} hint={HINTS[kind]} testId="check-say" read={kind === "sleep" ? slept : undefined} fields={c.fields.map((f) => ({ key: f.key, label: f.label, time: f.time, words: WORDS[f.key] || NEVER }))}
        onFill={(got) => { setTyped({ ...typed, ...got, ...(got.metres && c.fields[0].whole ? { metres: got.metres.split(".")[0] } : {}) }); setProblem(null); }} />
      {c.fields.filter((f) => !f.more).map(field)}
      {more.length > 0 && <details className="old"><summary>More from the sheet{filled(more)}</summary>{more.map(field)}</details>}
      {limbs.length > 0 && <details className="old"><summary>Each arm and leg{filled(limbs)}</summary><p className="dim">On an InBody sheet it's the part called Segmental Lean Analysis. Copy the kg, not the %.</p>{limbs.map(field)}</details>}
      {doubt && <p className="outcome" role="status" data-testid="scan-doubt">{doubt}</p>}
      <label className="label" htmlFor="check-date">Date</label>
      <input id="check-date" type="date" className="field" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} />
      {already && <p className="dim">You already have a scan for that day. Saving adds a second one.</p>}
      {canWeigh && <label className="inline"><span>Log {typed.weight_kg} kg as your weight that day too</span><input type="checkbox" className="tickbox" checked={weigh} onChange={() => setWeigh(!weigh)} /></label>}
      <label className="label" htmlFor="check-note">Note</label>
      <TextBox id="check-note" maxLength={300} value={note} placeholder={kind === "blood_pressure" ? "Morning or evening, seated" : "Optional"} onChange={setNote} />
      {problem && <p className="outcome bad" role="alert">{problem}</p>}
      <button className="btn primary wide" data-testid="check-save" disabled={busy} onClick={save}>Save</button>
    </Sheet>
  );
}

/** A file with several scans in it: tick the ones to keep. */
function ManyScans({ scans, words, onClose }: { scans: ScanRow[]; words: string; onClose: () => void }) {
  const have = new Set(Store.checkResults("body_scan", true).map((c) => c.date)), [off, setOff] = useState<Set<string>>(() => new Set(have));
  const keep = scans.filter((s) => !off.has(s.date)), toggle = (d: string) => { const n = new Set(off); if (!n.delete(d)) n.add(d); setOff(n); };
  return (
    <Sheet title={scans.length + " scans in that file"} onClose={onClose}>
      <p>{words}Untick any you don't want. {scans.some((s) => have.has(s.date)) && "Days you've already got start unticked."}</p>
      <div className="list tight">{scans.map((s) => {
        const doubt = scanDoubt(s.result);
        return <label className="listrow" key={s.date}><span><b>{dayDate(s.date)} {s.date.slice(0, 4)}</b><span className="dim">{resultText({ kind: "body_scan", result: s.result })}{doubt && ". " + doubt}</span></span>
          <input type="checkbox" className="tickbox" checked={!off.has(s.date)} onChange={() => toggle(s.date)} /></label>;
      })}</div>
      <button className="btn primary wide" data-testid="scans-save" disabled={!keep.length} onClick={() => { for (const s of keep) Store.addCheckResult("body_scan", s.date, s.result, ""); onClose(); }}>{keep.length ? "Save " + keep.length + (keep.length === 1 ? " scan" : " scans") : "Nothing ticked"}</button>
    </Sheet>
  );
}
