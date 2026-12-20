import { useEffect, useState, useSyncExternalStore } from "react";
import * as Store from "../data/store";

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
  return { name: parts[0] || "week", arg: parts[1] || "" };
}

// ---------- toast (same look as the old app) ----------
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t && t.classList.remove("show"), 2600);
}

// ---------- icons (unchanged from the old app) ----------
const svg = (inner: string, opts: { fill?: string; stroke?: string; sw?: string } = {}) => (
  <svg viewBox="0 0 24 24" fill={opts.fill || "none"} stroke={opts.stroke || "currentColor"} strokeWidth={opts.sw || "1.9"}
    dangerouslySetInnerHTML={{ __html: inner }} />
);
export const ICONS = {
  week: () => svg('<rect x="3.5" y="4.5" width="17" height="16" rx="2.5"/><path d="M3.5 9h17M8 3v3M16 3v3"/>'),
  history: () => svg('<path d="M4 5.5A8 8 0 1 1 3.2 12"/><path d="M3 5v4h4"/><path d="M12 8v4.4l3 1.8"/>'),
  charts: () => svg('<path d="M4 4v16h16"/><path d="M7 15l3.5-4 3 2.5L20 7"/>'),
  settings: () => svg('<path d="M6 7h12M6 12h12M6 17h12"/><circle cx="9" cy="7" r="2.1" fill="var(--bg)"/><circle cx="15" cy="12" r="2.1" fill="var(--bg)"/><circle cx="9" cy="17" r="2.1" fill="var(--bg)"/>'),
  check: () => svg('<path d="M5 12.5l4.2 4.2L19 6.5"/>', { sw: "2.6" }),
  chevL: () => svg('<path d="M15 5l-7 7 7 7"/>', { sw: "2.4" }),
  chevR: () => svg('<path d="M9 5l7 7-7 7"/>', { sw: "2.4" }),
  back: () => svg('<path d="M11 5l-7 7 7 7M4 12h16"/>', { sw: "2.2" }),
  bolt: () => svg('<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>', { fill: "currentColor", stroke: "none" }),
};

// ---------- save indicator ----------
function hhmm(t: number) { return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }

export function SaveStatus() {
  useStore();
  const q = Store.queue;
  const overall = q.overall();
  if (overall === "idle") return <div className="savebar" />;
  const text = overall === "saving" ? "Saving…" : overall === "failed" ? "Failed — not saved" : "Saved ✓ " + hhmm(q.lastConfirmedAt as number);
  return <div className="savebar"><div className={"savepill " + overall} role="status" aria-live="polite" data-testid="save-status">{text}</div></div>;
}

/** Shown on every screen while anything has failed: what failed, why, and Retry. */
export function FailedBanner() {
  useStore();
  const failed = Store.queue.failed();
  if (!failed.length) return null;
  const first = failed.slice(0, 3);
  return (
    <div className="failbanner card" role="alert">
      <div className="fb-title">{failed.length === 1 ? "1 change is NOT saved" : failed.length + " changes are NOT saved"}</div>
      {first.map((f) => (
        <div className="fb-item" key={f.key}><b>{f.status.label}</b><span>{f.status.error}</span></div>
      ))}
      {failed.length > first.length && <div className="fb-item"><span>…and {failed.length - first.length} more</span></div>}
      <p className="fb-hint">What you typed is still on screen. Don't close the app until this is fixed.</p>
      <button className="btn accent-btn" data-testid="retry" onClick={() => Store.queue.retryFailed()}>Retry</button>
    </div>
  );
}

/** A text box for numbers. Keeps exactly what you type (no reformatting while you type)
    and turns red if that field's save failed. */
export function NumInput(props: {
  value: string; onChange: (v: string) => void; className: string; placeholder?: string;
  decimal?: boolean; saveKeys?: string[]; ariaLabel?: string; testId?: string;
}) {
  useStore();
  const failed = (props.saveKeys || []).some((k) => Store.queue.keyState(k)?.state === "failed");
  return (
    <input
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
