/* Mic.tsx — a microphone on everything you can type in. It uses the phone's own speech-to-text
   (coach/voice.ts). Where a phone won't let the app listen, the same button opens the keyboard,
   which has a microphone of its own. What's heard goes in the box for you to check: speaking
   never saves anything that typing the same words wouldn't. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { flushSync } from "react-dom";
import * as Voice from "../coach/voice";
import { spokenFields, spokenNumber, tidy, type SaidField } from "../lib/spoken";
import { ICONS, NumInput, toast } from "./common";

/** A phone's keyboard has a microphone to fall back on. A computer's doesn't, so there the button
    only shows if the browser can listen. */
const HAS_KEYS_MIC = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
const SLOW = 4000;

export interface Mic { on: boolean; says: string | null; shown: boolean; tap: () => void; quiet: () => void }
/** One microphone. `hear` gets everything heard so far, and `done` when that's all of it.
    `keys` opens the keyboard instead, on a phone that won't let the app listen. */
export function useMic(hear: (heard: string, done: boolean) => void, keys: () => void): Mic {
  const works = useSyncExternalStore(Voice.subscribe, Voice.canListen);
  const [on, setOn] = useState(false), [says, setSays] = useState<string | null>(null);
  const stop = useRef<(() => void) | null>(null), to = useRef(hear);
  to.current = hear;
  useEffect(() => () => stop.current?.(), []);   // leaving the screen stops it
  const tap = () => {
    if (stop.current) return stop.current();
    setSays(null);
    if (!Voice.canListen()) return keys();
    let heard = "";
    Voice.hush(); setOn(true);
    const slow = setTimeout(() => setSays("Waiting for the microphone. The one on your keyboard works too."), SLOW);
    stop.current = Voice.listen((t) => { heard = t; to.current(t, false); }, (bad) => {
      clearTimeout(slow); stop.current = null; setOn(false); setSays(bad);
      if (heard) to.current(heard, true);
    }, () => { clearTimeout(slow); setSays(null); });
  };
  return { on, says, shown: works || on || HAS_KEYS_MIC, tap, quiet: () => setSays(null) };
}
export function MicButton({ mic, label = "Say it instead of typing", testId }: { mic: Mic; label?: string; testId?: string }) {
  if (!mic.shown) return null;
  return <button type="button" className={"micbtn" + (mic.on ? " hearing" : "")} aria-pressed={mic.on} aria-label={mic.on ? "Stop listening" : label} data-testid={testId} onClick={mic.tap}>{mic.on ? ICONS.stop() : ICONS.mic()}</button>;
}

// ---------------- words ----------------
type Box = HTMLInputElement & HTMLTextAreaElement;
/** A box for words, with a microphone in it. With `rows` it's a bigger one, and what you say is
    added to what's there (as a new line each time, with `lines`). Without, it takes its place. */
export function TextBox({ value, onChange, rows, lines, id, label, testId, placeholder, maxLength, failed, search, extra }: {
  value: string; onChange: (text: string) => void; rows?: number; lines?: boolean; id?: string; label?: string; testId?: string; placeholder?: string; maxLength?: number; failed?: boolean; search?: boolean; /** Another button in the box, under the microphone. */ extra?: ReactNode;
}) {
  const box = useRef<Box>(null), was = useRef("");
  const mic = useMic((heard) => {
    const said = tidy(heard, !!rows && !lines), text = rows && was.current.trim() ? was.current.replace(/\s+$/, "") + (lines ? "\n" : " ") + said : said;
    onChange(maxLength ? text.slice(0, maxLength) : text);
  }, () => { box.current?.focus(); toast("Now tap the mic on your keyboard."); });
  const props = { ref: box, id, value, placeholder: mic.on ? "Listening…" : placeholder, maxLength, className: "field" + (failed ? " fail" : ""), "aria-label": label, "data-testid": testId, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  return (
    <span className={"boxed" + (rows ? " tall" : "")}>
      {rows ? <textarea rows={rows} {...props} /> : <input autoComplete="off" {...(search ? { type: "search", enterKeyHint: "search" as const, autoCorrect: "off" } : {})} {...props} />}
      <MicButton mic={{ ...mic, tap: () => { if (!mic.on) was.current = value; mic.tap(); } }} />{extra}
      {mic.says && <span className="says" role="status">{mic.says}</span>}
    </span>
  );
}

// ---------------- one number ----------------
/** A number box with a microphone in it. The number keypad has no microphone, so on a phone that
    won't let the app listen, the box turns into one for words until you've said it. */
export function NumBox({ read = spokenNumber, ...p }: Parameters<typeof NumInput>[0] & { read?: (heard: string) => string | null }) {
  const [words, setWords] = useState<string | null>(null), box = useRef<HTMLInputElement>(null);
  const take = (heard: string): boolean => { const n = read(heard); if (n != null) p.onChange(p.decimal === false ? n.split(".")[0] : n); return n != null; };
  const mic = useMic((heard, done) => { if (!take(heard) && done) toast("I didn't catch a number in that."); }, () => { flushSync(() => setWords("")); box.current?.focus(); toast("Now tap the mic on your keyboard."); });
  // No room for a sentence under a number box, so these go at the bottom of the screen.
  useEffect(() => { if (mic.says) { toast(mic.says.length <= 45 ? mic.says : mic.on ? "Waiting for the microphone." : "Tap it again to use your keyboard's mic."); mic.quiet(); } }, [mic.says]);
  return (
    <span className="boxed">
      {words != null ? <input ref={box} className={p.className} value={words} placeholder="Say it" aria-label={p.ariaLabel} autoComplete="off" onChange={(e) => { setWords(e.target.value); take(e.target.value); }} onBlur={() => setWords(null)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} />
        : <NumInput {...p} placeholder={mic.on ? "…" : p.placeholder} />}
      <MicButton mic={mic} />
    </span>
  );
}

// ---------------- several numbers at once ----------------
/** One microphone for a group of number boxes, as a button and the line that goes under it, to
    place where they fit. `fill` gets what was said, and hands back what it did with it, or null
    if it couldn't make sense of it. */
export function useSay({ name, hint, fill, testId }: { name: string; hint: string; fill: (heard: string, done: boolean) => string | null; testId?: string }): { button: ReactNode; line: ReactNode } {
  const [words, setWords] = useState<string | null>(null), [heard, setHeard] = useState(""), [did, setDid] = useState<string | null>(null), box = useRef<HTMLInputElement>(null);
  const hear = (t: string, done: boolean) => { setHeard(t); const r = fill(t, done); if (done) setDid(r || "That didn't sound like numbers I can use. Try “" + hint + "”."); };
  const mic = useMic(hear, () => { flushSync(() => setWords("")); box.current?.focus(); });
  const go = () => { if (words?.trim()) hear(words, true); setWords(null); };
  const says = mic.on ? (heard ? "“" + heard + "”" : "Listening. Try “" + hint + "”.") : mic.says || did;
  return {
    button: mic.shown && <button type="button" className={"btn small withicon" + (mic.on ? " hearing" : "")} aria-pressed={mic.on} data-testid={testId} onClick={() => { setDid(null); setHeard(""); mic.tap(); }}>{mic.on ? ICONS.stop() : ICONS.mic()}{mic.on ? "Stop" : name}</button>,
    line: <>
      {words != null && <div className="typecode"><input ref={box} className="field" value={words} placeholder={hint} aria-label={name} autoComplete="off" data-testid={testId && testId + "-words"} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); go(); } }} /><button type="button" className="btn" onClick={go}>Fill in</button></div>}
      {words != null ? <p className="dim">Tap the mic on your keyboard and speak, or type it.</p> : says && <p className="dim said" role="status">{says}</p>}
    </>,
  };
}
/** The same for a form whose boxes have names: "450 calories, 30 grams of protein". */
export function SayFields({ name = "Say the numbers", hint, fields, read = spokenFields, onFill, testId }: {
  name?: string; hint: string; fields: (SaidField & { label: string })[]; read?: typeof spokenFields; onFill: (got: Record<string, string>) => void; testId?: string;
}) {
  const say = useSay({ name, hint, testId, fill: (heard, done) => {
    const got = read(heard, fields), keys = Object.keys(got);
    if (keys.length && done) onFill(got);
    return keys.length ? "Filled in " + fields.filter((f) => f.key in got).map((f) => f.label.toLowerCase() + " " + got[f.key]).join(", ") + ". Check it before you save." : null;
  } });
  return <div className="say">{say.button}{say.line}</div>;
}
