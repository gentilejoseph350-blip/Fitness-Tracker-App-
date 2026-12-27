/* rest.ts — the rest timer. It keeps the time you should start again rather than counting
   seconds, so it's still right after the phone has been locked or the app was in the
   background. It can only make a sound while the app is on screen. */
export interface Rest { endsAt: number; total: number }

const LINGER_MS = 60000;    // how long "Rest over" stays up
let rest: Rest | null = null;
let rang = false;
let sound = true;
let clock: ReturnType<typeof setInterval> | undefined;
let audio: AudioContext | null = null;
let tick = 0;
const listeners = new Set<() => void>();
function emit() { tick++; listeners.forEach((l) => l()); }
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getTick = () => tick;
export const current = () => rest;
export const secondsLeft = (now = Date.now()) => (rest ? Math.max(0, Math.ceil((rest.endsAt - now) / 1000)) : 0);

/** Start from a tap: phones only allow sound that a tap has switched on. */
export function start(seconds: number, withSound: boolean): void {
  sound = withSound; rang = false;
  rest = { endsAt: Date.now() + seconds * 1000, total: seconds };
  if (sound) wakeAudio();
  clearInterval(clock);
  clock = setInterval(check, 250);
  emit();
}
export function adjust(by: number): void {
  if (!rest) return;
  const left = Math.max(0, rest.endsAt - Date.now()) + by * 1000;
  if (left <= 0) { stop(); return; }
  rest = { endsAt: Date.now() + left, total: Math.max(rest.total + by, left / 1000) }; rang = false;
  emit();
}
export function stop(): void { clearInterval(clock); rest = null; emit(); }

let shown = -1;
function check() {
  if (!rest) return;
  const over = Date.now() - rest.endsAt;
  if (over > LINGER_MS) { stop(); return; }
  if (over >= 0 && !rang) {
    rang = true;
    if (over < 3000) { if (sound) beep(); navigator.vibrate?.(200); }   // not when you come back to it minutes later
    emit();
  }
  const s = secondsLeft();
  if (s !== shown) { shown = s; emit(); }
}

function wakeAudio() {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = "ambient";   // play over your music, don't stop it
    audio ||= new AudioContext();
    if (audio.state !== "running") void audio.resume().catch(() => {});
  } catch { audio = null; }
}
function beep() {
  if (!audio || audio.state !== "running") return;
  for (const at of [0, 0.25]) {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.start(t); o.stop(t + 0.2);
  }
}
export const clockText = (s: number) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
