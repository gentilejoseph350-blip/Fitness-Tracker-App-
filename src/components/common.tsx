import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as Store from "../data/store";
import { HERE } from "../data/phone";

export function useStore(): number {
  return useSyncExternalStore(Store.subscribe, Store.getTick);
}

export function useHash(): { name: string; arg: string } {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const parts = hash.replace(/^#\/?/, "").split("/");
  return { name: parts[0] || "insights", arg: decodeURIComponent(parts[1] || "") };
}

// ---------- toast ----------
/* Short messages. They have their own strip at the top of the screen (the same one as the
   save indicator), so they can't cover a button. Keep them under about 45 letters, or 30 with
   Undo beside them. */
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string, undo?: () => void) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  const words = document.createElement("span"), hide = () => t.classList.remove("show");
  words.textContent = msg;
  t.replaceChildren(words);
  if (undo) {
    const b = document.createElement("button");
    b.textContent = "Undo";
    b.onclick = () => { hide(); undo(); toast("Undone"); };
    t.append(b);
  }
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hide, undo ? 7000 : 2600);
}

// ---------- icons ----------
const svg = (inner: string, opts: { fill?: string; stroke?: string; sw?: string } = {}) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill={opts.fill || "none"} stroke={opts.stroke || "currentColor"} strokeWidth={opts.sw || "1.9"}
    dangerouslySetInnerHTML={{ __html: inner }} />
);
export const ICONS = {
  today: () => svg('<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>'),
  plan: () => svg('<rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M3.5 9.5h17M8 3v3M16 3v3M7.5 13.5h4M7.5 17h7"/>'),
  coach: () => svg('<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-5 4v-4.2A2.5 2.5 0 0 1 4 13.5z"/>'),
  history: () => svg('<path d="M4 5.5A8 8 0 1 1 3.2 12"/><path d="M3 5v4h4"/><path d="M12 8v4.4l3 1.8"/>'),
  progress: () => svg('<path d="M4 4v16h16"/><path d="M7 15l3.5-4 3 2.5L20 7"/>'),
  settings: () => svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.1"/><circle cx="9" cy="17" r="2.1"/>'),
  check: () => svg('<path d="M5 12.5l4.2 4.2L19 6.5"/>', { sw: "2.8" }),
  right: () => svg('<path d="M9 5l7 7-7 7"/>', { sw: "2.2" }),
  back: () => svg('<path d="M15 5l-7 7 7 7"/>', { sw: "2.4" }),
  swap: () => svg('<path d="M4 8h14M14.5 4.5L18 8l-3.5 3.5M20 16H6M9.5 12.5L6 16l3.5 3.5"/>'),
  note: () => svg('<path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="M14 6.5l3.5 3.5"/>'),
  send: () => svg('<path d="M12 20V5M5.5 11.5L12 5l6.5 6.5"/>', { sw: "2.6" }),
  food: () => svg('<path d="M7 3.5v17M4 3.5v4.5a3 3 0 0 0 6 0V3.5M17 20.5v-7M17 13.5c-2 0-3-1.8-3-4.8 0-3 1.2-5.2 3-5.2z"/>'),
  plus: () => svg('<path d="M12 5v14M5 12h14"/>', { sw: "2.4" }),
  scan: () => svg('<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M8 8.5v7M11 8.5v7M13.5 8.5v7M16 8.5v7"/>'),
  camera: () => svg('<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.4-2.2h5.2L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z"/><circle cx="12" cy="12.8" r="3.3"/>'),
  bolt: () => svg('<path d="M13 3.5L5.5 13.5H11l-1 7 7.5-10H12z"/>'),
  mic: () => svg('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>'),
  stop: () => svg('<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>'),
  sound: () => svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  mute: () => svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>'),
  up: () => svg('<path d="M5 15l7-7 7 7"/>', { sw: "2.2" }),
  down: () => svg('<path d="M5 9l7 7 7-7"/>', { sw: "2.2" }),
  bin: () => svg('<path d="M5 7h14M10 4h4M7 7l.8 12.5h8.4L17 7M10.3 11v5M13.7 11v5"/>'),
  body: () => svg('<circle cx="12" cy="5.4" r="2.4"/><path d="M5 11c2.2-.9 4.6-1.4 7-1.4s4.8.5 7 1.4M12 9.6v5.2M12 14.8l-2.6 5.7M12 14.8l2.6 5.7"/>'),
  watch: () => svg('<circle cx="12" cy="12" r="5.6"/><path d="M9 7.1l.7-3.6h4.6l.7 3.6M9 16.9l.7 3.6h4.6l.7-3.6M12 9.6V12l1.7 1.1"/>'),
  moon: () => svg('<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z"/>'),
  leaf: () => svg('<path d="M5 19c0-9 5-14 15-14 0 10-5 14.5-11.5 14.5-1.3 0-2.5-.5-3.5-.5zM5 19c2-4.5 5-7.5 9-9"/>'),
  how: () => svg('<circle cx="12" cy="12" r="8.6"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.7 2.2c-.9.5-1.3 1-1.3 1.9M12 16.6v.1"/>'),
  rules: () => svg('<path d="M10.5 6.5h10M10.5 12h10M10.5 17.5h10"/><path d="M3.4 6.6l1.4 1.4 2.4-2.8M3.4 12.1l1.4 1.4 2.4-2.8M3.4 17.6l1.4 1.4 2.4-2.8"/>'),
  attach: () => svg('<path d="M19 11.5l-7.2 7.2a4.4 4.4 0 0 1-6.2-6.2l7.6-7.6a2.9 2.9 0 0 1 4.1 4.1l-7.5 7.5a1.4 1.4 0 0 1-2-2l6.7-6.7"/>'),
  close: () => svg('<path d="M6 6l12 12M18 6L6 18"/>', { sw: "2.2" }),
  share: () => svg('<path d="M12 15V3.8M8.2 7.2L12 3.5l3.8 3.7M8.5 10.5H6v10h12v-10h-2.5"/>'),
  upload: () => svg('<path d="M12 15.5V4.5M7.8 8.7L12 4.5l4.2 4.2M4.5 15v3A2.5 2.5 0 0 0 7 20.5h10a2.5 2.5 0 0 0 2.5-2.5v-3"/>'),
  flag: () => svg('<path d="M6 21V4M6 4.8c4-2.2 7 2.2 12 0v9c-5 2.2-8-2.2-12 0"/>'),
  insights: () => svg('<rect x="3.8" y="3.8" width="7" height="9" rx="2"/><rect x="13.2" y="3.8" width="7" height="5" rx="2"/><rect x="13.2" y="11.2" width="7" height="9" rx="2"/><rect x="3.8" y="15.2" width="7" height="5" rx="2"/>'),
  weights: () => svg('<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>', { sw: "2.1" }),
  swim: () => svg('<circle cx="16.8" cy="7.2" r="2.1"/><path d="M4.5 13l6.6-6.3 4.4 5.2M3.5 16.5c1.4 0 1.4 1.2 2.8 1.2s1.5-1.2 2.9-1.2 1.4 1.2 2.8 1.2 1.5-1.2 2.9-1.2 1.4 1.2 2.8 1.2 1.4-1.2 2.8-1.2"/>'),
  class: () => svg('<path d="M9 8.6V6.8a3 3 0 0 1 6 0v1.8"/><path d="M8.3 8.6h7.4c2 1.7 3 3.7 3 5.9 0 3-1.9 5.5-4 5.5H9.3c-2.1 0-4-2.5-4-5.5 0-2.2 1-4.2 3-5.9z"/>'),
  cardio: () => svg('<circle cx="14.8" cy="4.9" r="2"/><path d="M6.5 10l3.7-2.6 4 1.7-2.7 4.9 3.5 2.2-1 4.8M11.3 14.2l-2.1 3.3-4.2.6M14.2 9.3l1.7 2.5 3.3-.4"/>'),
  heart: () => svg('<path d="M12 20c-5.2-3.9-8.3-7-8.3-10.7A4.4 4.4 0 0 1 8.2 4.9c1.6 0 3 .8 3.8 2.2.8-1.4 2.2-2.2 3.8-2.2a4.4 4.4 0 0 1 4.5 4.4C20.3 13 17.2 16.1 12 20z"/>'),
  scale: () => svg('<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M8 10.5a5 5 0 0 1 8 0l-2.6 1.9a2 2 0 0 0-2.8 0zM12 11.7l1.3-2.3"/>'),
  steps: () => svg('<path d="M8.3 4.2c1.8 0 2.9 1.8 2.9 4 0 1.5-.5 2.6-.7 4H6.3c-.2-1.5-.9-2.5-.9-4.1 0-2.2 1.1-3.9 2.9-3.9zM6.5 14.6h3.9c0 1.7-.6 2.9-1.9 2.9s-2-1.2-2-2.9zM16 7.5c1.7 0 2.7 1.6 2.7 3.7 0 1.5-.6 2.5-.8 3.9h-3.9c-.2-1.4-.7-2.4-.7-3.8 0-2.2 1-3.8 2.7-3.8zM14 17.5h3.8c0 1.6-.6 2.7-1.9 2.7s-1.9-1.1-1.9-2.7z"/>'),
  flame: () => svg('<path d="M12 3.5c.5 3.3 5.5 5.3 5.5 10.3a5.5 5.5 0 0 1-11 0c0-2 .9-3.4 2-4.5.3 1.3.9 2 1.7 2.3-.3-3.2.3-6 1.8-8.1z"/>'),
  ruler: () => svg('<rect x="2.8" y="8.5" width="18.4" height="7" rx="1.5"/><path d="M6.8 8.5v3M10.3 8.5v2M13.8 8.5v3M17.3 8.5v2"/>'),
  battery: () => svg('<rect x="3.5" y="8" width="15" height="8.5" rx="2.2"/><path d="M20.8 11v2.5M7 11.2v2.2M10.5 11.2v2.2"/>'),
  lungs: () => svg('<path d="M12 4v7.5M12 11.5c-1 1-2 1.5-3 1.7M12 11.5c1 1 2 1.5 3 1.7M8.8 7.2C5.6 8.8 4 13 4 17.3c0 1.7 1 2.6 2.5 2.3 2-.4 3.1-1.3 3.1-3.5V8.2c0-.9-.3-1.3-.8-1zM15.2 7.2c3.2 1.6 4.8 5.8 4.8 10.1 0 1.7-1 2.6-2.5 2.3-2-.4-3.1-1.3-3.1-3.5V8.2c0-.9.3-1.3.8-1z"/>'),
  bulb: () => svg('<path d="M9.5 17.5h5M10.2 20.3h3.6M8.7 14.8a6 6 0 1 1 6.6 0c-.6.5-.8 1.2-.8 2.7h-5c0-1.5-.2-2.2-.8-2.7z"/>'),
  trophy: () => svg('<path d="M7.5 4.5h9v5a4.5 4.5 0 0 1-9 0zM7.5 6H4.5c0 3 1.2 4.5 3.3 4.7M16.5 6h3c0 3-1.2 4.5-3.3 4.7M12 14v3.5M8.5 20h7M10 17.5h4"/>'),
  drink: () => svg('<path d="M6.5 5h11l-1.3 13.3a2 2 0 0 1-2 1.7H9.8a2 2 0 0 1-2-1.7zM7.1 10.5h9.8"/>'),
  sunrise: () => svg('<path d="M4 18h16M7 15a5 5 0 0 1 10 0M12 4.5V7M4.8 8.3l1.7 1.6M19.2 8.3l-1.7 1.6"/>'),
  sun: () => svg('<circle cx="12" cy="12" r="4"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6L18 18M18 6l-1.4 1.4M7.4 16.6L6 18"/>'),
  snack: () => svg('<path d="M12 7.5c-2.7-1.9-7-.8-7 4.2 0 4.2 2.7 8.3 4.9 8.3.9 0 1.2-.5 2.1-.5s1.2.5 2.1.5c2.2 0 4.9-4.1 4.9-8.3 0-5-4.3-6.1-7-4.2zM12 7.5c0-2 .9-3.3 2.7-4"/>'),
  pulse: () => svg('<path d="M3 12.5h3.6l2.2-6 3.6 12 2.7-8 1.5 2h4.4"/>', { sw: "2" }),
  goal: () => svg('<circle cx="12" cy="12" r="8.3"/><circle cx="12" cy="12" r="4.4"/><circle cx="12" cy="12" r=".6"/>'),
  grip: () => svg('<path d="M9 6v.1M15 6v.1M9 12v.1M15 12v.1M9 18v.1M15 18v.1"/>', { sw: "3" }),
  minus: () => svg('<path d="M6 12h12"/>', { sw: "3" }),
};

/* iPhones slide the keyboard over the page without telling it. --kb is how much of the bottom
   is covered, so panels and the coach's message box can sit above it. */
const seen = window.visualViewport;
if (seen) {
  const note = () => document.documentElement.style.setProperty("--kb", (seen.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - seen.height - seen.offsetTop))) + "px");
  seen.addEventListener("resize", note); seen.addEventListener("scroll", note);
}

/** Keep a number and its unit on the same line, and a date in one piece: "2 h 49 min" never splits after the 2. */
export const tie = (text: string) => text.replace(/(\d) (?=(h|min|kg|g|kcal|bpm|ms|reps|weeks?|months?|sessions?|× \d|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b)/g, "$1\u00a0").replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) (?=\d)/g, "$1\u00a0").replace(/ × /g, "\u00a0×\u00a0").replace(/(\d\u00a0h) (?=\d)/g, "$1\u00a0");
/** Go back to wherever you came from. */
export const goBack = () => { if (history.length > 1) history.back(); else location.hash = "#/insights"; };

/** A panel that slides up from the bottom. The browser handles focus and the Esc key.
    `mayClose` can say no, when closing would lose something. */
export function Sheet({ title, onClose, mayClose = () => true, children }: { title: string; onClose: () => void; mayClose?: () => boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), close = () => { if (mayClose()) ref.current?.close(); };
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} className="sheet" aria-label={title} onClose={onClose} onCancel={(e) => { if (e.target === ref.current && !mayClose()) e.preventDefault(); }} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div className="sheet-in">
        <div className="sheet-head"><h2>{title}</h2><button className="iconbtn" aria-label="Close" onClick={close}>{ICONS.close()}</button></div>
        {children}
      </div>
    </dialog>
  );
}

export function Choice<T extends string>({ value, options, onChange, label }: { value: T | null; options: { v: T; text: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map((o) => <button type="button" key={o.v} aria-pressed={value === o.v} onClick={() => onChange(o.v)}>{o.text}</button>)}
    </div>
  );
}

// ---------- save indicator ----------
function hhmm(t: number) { return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }

export function SaveStatus() {
  useStore();
  const q = Store.queue;
  const overall = q.overall();
  if (overall === "idle") return <div className="savebar" />;
  const n = q.waiting().length;
  const text = overall === "waiting" ? "No signal. " + n + (n === 1 ? " entry" : " entries") + " waiting" : overall === "saving" ? "Saving…" : overall === "failed" ? "Failed — not saved" : "Saved ✓ " + hhmm(q.lastConfirmedAt as number);
  return <div className="savebar"><div className={"savepill " + overall} role="status" aria-live="polite" data-testid="save-status">{text}</div></div>;
}

/** Shown on every screen while anything has failed: what failed, why, and Retry. */
export function FailedBanner() {
  useStore();
  const failed = Store.queue.failed();
  if (!failed.length) return null;
  const first = failed.slice(0, 3);
  return (
    <div className="failbanner" role="alert">
      <div className="fb-title">{failed.length === 1 ? "1 change is NOT saved" : failed.length + " changes are NOT saved"}</div>
      {first.map((f) => (
        <div className="fb-item" key={f.key}><b>{f.status.label}</b><span>{f.status.error}</span></div>
      ))}
      {failed.length > first.length && <div className="fb-item"><span>…and {failed.length - first.length} more</span></div>}
      <p className="fb-hint">{Store.phoneStorageWorks() ? "What you typed is kept on " + HERE + " until it's saved." : "What you typed is still on screen. Don't close the app until this is fixed."}</p>
      <button className="btn primary" data-testid="retry" onClick={() => Store.queue.retryFailed()}>Retry</button>
    </div>
  );
}

/** With no signal: say so once, plainly, and say where your entries are. */
export function OfflineNote() {
  useStore();
  const waiting = Store.queue.waiting().length;
  if (!waiting && !(Store.isPartial() && navigator.onLine === false)) return null;
  const at = Store.getLoadedAt();
  return (
    <p className={"offnote" + (waiting && !Store.phoneStorageWorks() ? " bad" : "")} data-testid="offline-note">
      {!waiting ? "No signal. This is the copy on " + HERE + (at ? " from " + new Date(at).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "") + "."
        : Store.phoneStorageWorks() ? "Keep logging. Your entries are kept on " + HERE + " and go up by themselves when there's signal."
        : "This browser won't let the app keep entries. Don't close the app until there's signal and it says Saved."}
    </p>
  );
}

/** A text box for numbers. Keeps exactly what you type (no reformatting while you type)
    and turns red if that field's save failed. */
export function NumInput(props: {
  value: string; onChange: (v: string) => void; className: string; placeholder?: string;
  decimal?: boolean; id?: string; saveKeys?: string[]; ariaLabel?: string; testId?: string;
}) {
  useStore();
  const failed = (props.saveKeys || []).some((k) => Store.queue.keyState(k)?.state === "failed");
  return (
    <input
      id={props.id}
      className={props.className + (failed ? " fail" : "")}
      type="text"
      inputMode={props.decimal === false ? "numeric" : "decimal"}
      autoComplete="off"
      value={props.value}
      placeholder={props.placeholder}
      aria-label={props.ariaLabel}
      aria-invalid={failed || undefined}
      data-testid={props.testId}
      onChange={(e) => props.onChange(e.target.value)}
    />
  );
}
