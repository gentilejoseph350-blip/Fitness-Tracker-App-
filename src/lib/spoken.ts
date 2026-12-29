/* spoken.ts — numbers said out loud, put into boxes: "eighty kilos for eight", "82 and a half",
   "450 calories, 30 grams of protein". Phones mostly write numbers as digits, but not always, and
   they often hear "for" as "4". Pure functions, no app state. */
import type { Unit } from "./plan";
import type { Effort } from "./training";

const SMALL = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const isNumber = (w = "") => /^\d+(\.\d+)?$/.test(w) || SMALL.includes(w) || TENS.includes(w);
/** The number that starts at that word, if one does: "a hundred and two and a half". */
function numberAt(w: string[], at: number): { n: number; next: number } | null {
  let i = at, thousands = 0, n: number | null = null, room = 0, typed = false;   // room = how small a number can still be added on
  if (w[i] === "half" || (w[i] === "a" && w[i + 1] === "half")) return { n: 0.5, next: i + (w[i] === "a" ? 2 : 1) };
  if (w[i] === "a" && /^(hundred|thousand)$/.test(w[i + 1] || "")) { n = 1; i++; }
  for (; i < w.length; i++) {
    const x = w[i], s = SMALL.indexOf(x), t = TENS.indexOf(x) * 10;
    if (/^\d+(\.\d+)?$/.test(x)) { if (n != null) break; n = Number(x); typed = true; }
    else if (x === "hundred" && n != null && n < 100) { n *= 100; room = 100; }
    else if (x === "thousand" && n != null) { thousands = n * 1000; n = null; room = 1000; }
    else if (x === "oh" && n != null && n < 10 && !typed) { n *= 100; room = 10; }                       // "one oh five"
    else if (t > 0 && (n == null || room >= 100)) { n = (n || 0) + t; room = 10; }
    else if (t > 0 && n != null && n > 0 && n < 10 && !typed && room === 0) { n = n * 100 + t; room = 10; }   // "one twenty"
    else if (s >= 0 && (n == null || room >= 100 || (room === 10 && s > 0 && s < 10))) { n = (n || 0) + s; room = 0; }
    else if (!(x === "and" && room >= 100 && isNumber(w[i + 1]))) break;
  }
  if (n == null && !thousands) return null;
  let sum = thousands + (n || 0), part = "";
  if (w[i] === "point") { let j = i + 1; for (; j < w.length && isNumber(w[j]) && !part.includes("."); j++) part += /^\d/.test(w[j]) ? w[j] : String(Math.max(SMALL.indexOf(w[j]), 0)); if (part) { sum += Number("0." + part.replace(".", "")); i = j; } }
  const tail = w.slice(i, i + 3).join(" "), bit = /^and (a )?half\b/.test(tail) ? 0.5 : /^and (a )?quarter\b/.test(tail) ? 0.25 : /^and three quarters\b/.test(tail) ? 0.75 : 0;
  if (bit) { sum += bit; i += w[i + 1] === "a" || bit === 0.75 ? 3 : 2; }
  return { n: Math.round(sum * 1000) / 1000, next: i };
}
/** The same words with every number written in digits, in small letters. */
export function digits(text: string): string {
  const w = text.toLowerCase().replace(/½/g, " and a half ").replace(/\btwice\b/g, "2 times").replace(/\bonce\b/g, "1 time").replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/(\d),(?=\d)/g, "$1.").replace(/(\d)(?=[a-z×])/g, "$1 ").replace(/[×✕*]/g, " x ").replace(/\bx(?=\d)/g, "x ").replace(/[-–/]/g, " ").replace(/\.(?!\d)/g, " ").replace(/[^a-z0-9.:%\s]/g, " ").split(/\s+/).filter(Boolean), out: string[] = [];
  for (let i = 0; i < w.length;) { const got = numberAt(w, i); if (got) { out.push(String(got.n)); i = got.next; } else out.push(w[i++]); }
  return out.join(" ");
}
/** The first number said, or null. */
export const spokenNumber = (text: string): string | null => /\d+(\.\d+)?/.exec(digits(text))?.[0] ?? null;
const STONE = 6.35029, POUND = 0.45359;
const kg = (n: number) => String(Math.round(n * 10) / 10);
/** A body weight: kilos, pounds, or stones and pounds. */
export function spokenWeight(text: string): string | null {
  const t = digits(text), st = /(\d+(?:\.\d+)?) (?:stones?|st)\b(?: (?:and )?(\d+(?:\.\d+)?))?/.exec(t), lb = /(\d+(?:\.\d+)?) (?:lbs?|pounds?)\b/.exec(t);
  return st ? kg(Number(st[1]) * STONE + Number(st[2] || 0) * POUND) : lb ? kg(Number(lb[1]) * POUND) : spokenNumber(text);
}

/** Time asleep, in hours: "seven and a half hours", "7 hours 20". */
export function spokenHours(text: string): string | null { const m = /(\d+) hours?(?: and)? (\d+)\b/.exec(digits(text)); return m && Number(m[2]) < 60 ? String(Math.round((Number(m[1]) + Number(m[2]) / 60) * 100) / 100) : spokenNumber(text); }
/** Sets and reps for the plan: "3 sets of 8 to 12", "4 by 6", "30 seconds". */
export function spokenScheme(text: string): { sets?: string; min?: string; max?: string } {
  const t = digits(text), all: string[] = t.match(/\d+/g) || [], sets = /(\d+) sets?\b/.exec(t)?.[1] || /\b(\d+) (?:x|by) \d/.exec(t)?.[1] || (all.length > 2 ? all[0] : undefined);
  if (sets) all.splice(all.indexOf(sets), 1);
  return { ...(sets ? { sets } : {}), ...(all.length ? { min: all[0], max: all[1] || all[0] } : {}) };
}

// ---------------- one set ----------------
export interface SaidSet { weight?: string; amount?: string; sets?: number; effort?: Effort; /** "Same again". */ same?: boolean }
/** "80 kilos for 8", "8 at 80", "3 sets of 8 at 80, last one was a grind", "same again", "45 seconds". */
export function spokenSet(text: string, o: { weighted: boolean; unit: Unit }): SaidSet | null {
  let t = " " + digits(text) + " ";
  const out: SaidSet = {}, take = (re: RegExp): RegExpExecArray | null => { const m = re.exec(t); if (m) t = t.replace(m[0], " "); return m; };
  if (/\b(same|again)\b/.test(t)) out.same = true;
  out.effort = /\b(easy|light)\b/.test(t) ? "easy" : /\b(grind|hard|tough|heavy|brutal|failure|failed)\b/.test(t) ? "grind" : /\b(solid|good|fine|okay|ok|steady)\b/.test(t) ? "solid" : undefined;
  take(/\bset \d+ (was |is )?/);
  const sets = take(/\b(\d+) sets?( of)?\b/), pounds = take(/\b(\d+(?:\.\d+)?) (lbs?|pounds?)\b/), kilos = !pounds && take(/\b(\d+(?:\.\d+)?) ?(kgs?|kilos?|kilograms?|kilogrammes?|k)\b/);
  if (sets) out.sets = Number(sets[1]);
  if (o.weighted && pounds) out.weight = String(Math.round(Number(pounds[1]) * POUND * 2) / 2); else if (o.weighted && kilos) out.weight = kilos[1];
  const mins = o.unit === "seconds" && take(/\b(\d+|a) minutes?( and)?( (\d+))?( seconds?| secs?)?\b/), said = !mins && take(/\b(\d+) (reps?|repetitions?|times|seconds?|secs?|metres?|meters?|m|widths?|lengths?)\b/);
  if (mins) out.amount = String((mins[1] === "a" ? 1 : Number(mins[1])) * 60 + Number(mins[4] || 0)); else if (said) out.amount = said[1];
  if (o.weighted && !out.weight && !out.amount) {
    const at = /\b(\d+) (?:at|with|on) (\d+(?:\.\d+)?)\b/.exec(t), by = /\b(\d+(?:\.\d+)?) (?:for|x|by) (\d+)\b/.exec(t);
    if (at) [out.amount, out.weight] = [at[1], at[2]]; else if (by) [out.weight, out.amount] = [by[1], by[2]];
  } else if (!o.weighted && !out.amount && !sets) { const by = /\b(\d+) (?:x|by) (\d+)\b/.exec(t); if (by) { out.sets = Number(by[1]); out.amount = by[2]; } }
  // Whatever's left are bare numbers, in the order they were said.
  const left: string[] = t.match(/\b\d+(\.\d+)?\b/g) || [];
  if (o.weighted && !out.weight && !out.amount && left.length) {
    if (left.length >= 3 && left[1] === "4") [out.weight, out.amount] = [left[0], left[2]];      // "80 for 8", heard as "80 4 8"
    else if (left.length >= 2) [out.weight, out.amount] = [left[0], left[1]];
    else if (Number(left[0]) > 30 || left[0].includes(".")) out.weight = left[0]; else out.amount = left[0];
  } else if (!out.amount && left.length) out.amount = left[left.length - 1];
  else if (o.weighted && !out.weight && left.length) out.weight = left[0];
  if (out.amount?.includes(".")) delete out.amount;
  for (const k of ["effort", "sets"] as const) if (out[k] == null || out[k] === 0) delete out[k];
  return Object.keys(out).length ? out : null;
}

// ---------------- several boxes at once ----------------
export interface SaidField { key: string; /** What you might call it. */ words: RegExp; /** Minutes and seconds, like 7:42. */ time?: boolean }
/** "450 calories, 30 protein" or "protein 30, calories 450" → each number in its own box. With no
    names, numbers go in the order they were said: "120 over 80". */
export function spokenFields(text: string, fields: SaidField[]): Record<string, string> {
  let t = digits(text);
  if (fields.some((f) => f.time)) t = t.replace(/\b(\d+) (?:minutes?|mins?)(?: and)?(?: (\d+)(?: seconds?| secs?)?)?/g, (_, m: string, s = "0") => m + ":" + String(s).padStart(2, "0"));
  const nums = [...t.matchAll(/\d+(?::\d+(?:\.\d+)?)?(?:\.\d+)?/g)].map((m) => ({ text: m[0], at: m.index, end: m.index + m[0].length })), out: Record<string, string> = {}, used = new Set<number>();
  const named = fields.flatMap((f) => { const m = f.words.exec(t); return m ? [{ f, at: m.index, end: m.index + m[0].length }] : []; }).sort((a, b) => a.at - b.at);
  const fits = (f: SaidField, i: number) => !used.has(i) && !!f.time === nums[i].text.includes(":");
  const give = (f: SaidField, i: number) => { if (i >= 0) { used.add(i); out[f.key] = nums[i].text; } return i >= 0; };
  if (!named.length) { for (const f of fields) give(f, nums.findIndex((_, i) => fits(f, i))); return out; }
  const first = nums.length > 0 && nums[0].at < named[0].at;   // the number comes before its name
  const before = (x: (typeof named)[number]) => nums.reduce((best, n, i) => (n.end <= x.at && fits(x.f, i) ? i : best), -1), after = (x: (typeof named)[number]) => nums.findIndex((n, i) => n.at >= x.end && fits(x.f, i));
  for (const x of named) if (!give(x.f, first ? before(x) : after(x))) give(x.f, first ? after(x) : before(x));
  // "2000 metres in 7 minutes 42": minutes and seconds don't need naming to be understood.
  for (const f of fields) if (f.time && !out[f.key]) give(f, nums.findIndex((_, i) => fits(f, i)));
  return out;
}

/** What you said, tidied for a box: a capital to start with, no full stop left on the end of a name. */
export function tidy(heard: string, sentence = false): string { const t = heard.trim(), s = sentence ? t : t.replace(/[.!?]+$/, ""); return s.charAt(0).toUpperCase() + s.slice(1); }
