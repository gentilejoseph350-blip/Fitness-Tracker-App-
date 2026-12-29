/* voice.ts — speaking instead of typing, and having the coach's replies read out. Both use what
   the phone's browser provides. The microphone buttons themselves are in components/Mic.tsx.

   What you say goes into a box for you to check, never straight to the coach or the database.
   Some iPhones offer speech in web apps but then never answer, so if it hasn't started after a
   while it gives up, and from then on every microphone points to the keyboard's own one. */
interface Heard { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface Recognition {
  lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void;
  onstart: (() => void) | null; onresult: ((e: Heard) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
}
const there = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
const Recogniser = there.SpeechRecognition || there.webkitSpeechRecognition;
let broken = false;   // tried here, and it doesn't work
export const canListen = () => !!Recogniser && !broken;
/** Every microphone on screen needs to know when one of them finds out it doesn't work. */
const watching = new Set<() => void>();
export const subscribe = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };
const giveUp = () => { broken = true; watching.forEach((f) => f()); };
/** Only one listens at a time: starting another ends this one. */
let current: (() => void) | null = null;

const TO_START = 15000, TO_SPEAK = 8000, TO_STOP = 1500;   // the first allows for a permission question
const USE_KEYS = " Tap the microphone on your keyboard instead.";
/** Start listening. `onText` gets everything heard so far, `onReady` says it has begun. Hands
    back a way to stop. */
export function listen(onText: (heard: string) => void, onEnd: (problem: string | null) => void, onReady?: () => void): () => void {
  current?.();
  const r = new Recogniser!();
  let heard = "", over = false, timer: ReturnType<typeof setTimeout>;
  const end = (problem: string | null) => { if (over) return; over = true; if (current === quit) current = null; clearTimeout(timer); try { r.abort(); } catch { /* already stopped */ } onEnd(heard ? null : problem); };
  const quit = () => end(null);
  const wait = (ms: number, problem: string | null, dead = false) => { clearTimeout(timer); timer = setTimeout(() => { if (dead) giveUp(); end(problem); }, ms); };
  current = quit;
  r.lang = "en-GB"; r.interimResults = true; r.continuous = false;
  r.onstart = () => { onReady?.(); wait(TO_SPEAK, "I didn't hear anything."); };
  r.onresult = (e) => { heard = Array.from(e.results, (x) => x[0].transcript).join("").trim(); onText(heard); wait(TO_SPEAK, null); };
  r.onerror = (e) => {
    if (e.error === "aborted") return end(null);
    if (e.error === "no-speech") return end("I didn't hear anything.");
    if (e.error === "network") return end("Turning speech into text needs signal here." + USE_KEYS);
    giveUp();
    end("This phone won't let the app use the microphone." + USE_KEYS);
  };
  r.onend = () => end(null);
  wait(TO_START, "The microphone isn't working in this app." + USE_KEYS, true);
  try { r.start(); } catch { giveUp(); setTimeout(() => end("The microphone isn't working in this app." + USE_KEYS), 0); }
  return () => { try { r.stop(); } catch { /* not started */ } wait(TO_STOP, null); };
}

// ---------------- reading replies out ----------------
export const canSpeak = typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
/** iPhones only let a page talk once a tap has set it going, so a silent word goes out when
    you send your message. */
export function wakeVoice() { if (!canSpeak || speechSynthesis.speaking) return; const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); }
export function say(text: string) {
  if (!canSpeak || !text.trim()) return;
  if (speechSynthesis.speaking) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-GB";
  speechSynthesis.speak(u);
}
export function hush() { if (canSpeak) speechSynthesis.cancel(); }
