/* coachApi.ts — the conversation with the coach, and anything else that asks Claude. */
import { callServer, type Answer } from "./server";
import * as Store from "./store";
import { turnDown, type ChatAction } from "../coach/actions";
import { buildCatalogue, buildContext, recentDecisions } from "../coach/context";
import { lookUp, lookWords, type Look } from "../coach/lookup";
import { fits, withNote, type Paper } from "../lib/files";
import type { PlanRead } from "../lib/planRead";

export type CoachStatus = { state: "checking" } | { state: "off" } | { state: "ready"; spent: number; limit: number } | { state: "problem"; message: string };

let status: CoachStatus = { state: "checking" };
let sending = false, building = false, looking = "";
let problem: string | null = null;
const listeners = new Set<() => void>();
let tick = 0;
function emit() { tick++; listeners.forEach((l) => l()); }
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getTick = () => tick;
export const getStatus = () => status;
export const isSending = () => sending;
/** Writing a whole plan, which takes a while. */
export const isBuilding = () => sending && building;
/** What it's having another look at before it answers, in words, or "". */
export const lookingAt = () => (sending ? looking : "");
export const getProblem = () => problem;

interface Reply { text?: string; actions?: ChatAction[]; /** It wants to see these before it answers. */ look?: Look[] }
/** What every answer tells us: whether the coach is set up, and what today has cost. */
function note(json: Answer | null) {
  if (!json || json.code === "not_configured") status = { state: "off" };
  else if (json.limit != null) status = { state: "ready", spent: json.spent || 0, limit: json.limit };
}

export async function checkStatus(): Promise<void> {
  try {
    const { ok, json } = await callServer<Answer>("/api/chat", "GET");
    note(json);
    if (json && !ok && json.code !== "not_configured") status = { state: "problem", message: json.message || "The coach isn't available right now." };
  } catch (e) { status = { state: "problem", message: (e as Error).message }; }
  emit();
}

// ---------------- files ----------------
/* Files you send are never stored. They're kept in memory while the app is open, so the coach can
   still see them when you ask something else about them, and that's all. */
const held = new Map<string, Paper[]>();
let owner = "";
const KEEP = 3, MOST_AT_ONCE = 6;   // the last few messages that had any, and the most files (as in server/chat.js)
export function filesOf(id: string): Paper[] {
  if (owner !== Store.getUserId()) { held.clear(); owner = Store.getUserId(); }
  return held.get(id) || [];
}
function hold(id: string, files: Paper[]) {
  filesOf(id); held.set(id, files);
  for (const old of [...held.keys()].slice(0, -KEEP)) { for (const f of held.get(old)!) if (f.url) URL.revokeObjectURL(f.url); held.delete(old); }
}
interface Sent { name: string; type: string; data?: string; text?: string }
/** The files to send again with these messages: the newest first, for as long as they fit. */
async function sentFiles(messages: Store.ChatMessage[]): Promise<Map<string, Sent[]>> {
  const out = new Map<string, Sent[]>(), all: Paper[] = [];
  for (const m of [...messages].reverse()) {
    const mine = filesOf(m.id);
    if (!mine.length) continue;
    if (all.length + mine.length > MOST_AT_ONCE || !fits([...all, ...mine])) break;
    all.push(...mine);
    out.set(m.id, await Promise.all(mine.map(async (f) => (f.text != null ? { name: f.name, type: f.type, text: f.text } : { name: f.name, type: f.type, data: await base64(f.blob!) }))));
  }
  return out;
}

const LOOKS = 2;
/** Ask for a reply to the conversation as it stands (the last message must be yours). If it wants
    to see more of what you've logged first, that's looked up here and it's asked again. */
export async function ask(): Promise<void> {
  if (sending) return;
  const messages = Store.chatMessages();
  if (messages[messages.length - 1]?.role !== "user") return;
  const who = Store.getUserId();
  sending = true; building = isDeep(messages); looking = ""; problem = null; emit();
  try {
    const recent = messages.slice(-14), files = await sentFiles(recent);
    let found = "";
    for (let looks = LOOKS; ; looks--) {
      const { ok, json } = await callServer<Reply>("/api/chat", "POST", {
        messages: recent.map((m) => ({ role: m.role, text: m.text, ...(files.has(m.id) ? { files: files.get(m.id) } : {}) })),
        context: buildContext().slice(0, 72000) + recentDecisions(messages).slice(0, 12000) + found, catalogue: buildCatalogue(), deep: building, looks,
      });
      note(json);
      if (Store.getUserId() !== who) break;
      if (json && ok && json.look?.length && looks > 0) { looking = lookWords(json.look[0]); emit(); found += lookUp(json.look, 17500).slice(0, 18000); continue; }
      if (json && !ok && json.code !== "not_configured") problem = json.message || "The coach couldn't answer.";
      else if (json && ok) {
        const actions = json.actions || [];
        for (const a of actions) if (a.replaces) overtake(a.replaces);
        Store.saveChatMessage(Store.newChatMessage("assistant", json.text || "", actions));
      }
      break;
    }
  } catch (e) { problem = (e as Error).message; }
  sending = false; emit();
}
/** A corrected card takes the place of the one before it. */
function overtake(short: string) {
  const id = short.replace(/[[\]\s]/g, "");
  if (id.length < 6) return;
  for (const m of Store.chatMessages().slice(-20)) for (const a of m.actions) if (a.status === "proposed" && a.id.startsWith(id)) { turnDown(a, "replaced"); Store.saveChatMessage(m); }
}
/** Writing a whole plan needs more thought (and a minute or so). */
export function isDeep(messages: Store.ChatMessage[]): boolean {
  const last = messages.slice(-8);
  return last.some((m) => m.actions.some((a) => a.type === "build_plan" && a.status === "proposed")) || last.some((m) => m.role === "user" && /\b(new|whole|build|write|make|create)\b.{0,30}\b(plan|programme|program)\b|\bplan from scratch\b/i.test(m.text));
}
export function send(text: string, files: Paper[] = []) {
  const m = Store.newChatMessage("user", withNote(text.trim(), files));
  if (files.length) hold(m.id, files);
  Store.saveChatMessage(m);
  void ask();
}

// ---------------- reading a photo or a file ----------------
export interface FoodGuess { items: { name: string; portion: string; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number; /** The calories were printed there, so they aren't a guess. */ printed?: boolean }[]; unsure: string }
export interface LabelRead { found: boolean; name: string; brand: string; per: "100g" | "100ml" | "serving"; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; serving_name: string; serving_amount: number | null }
export interface ScanRead { found: boolean; date: string; converted: boolean; [number: string]: number | string | boolean | null }
/** One result off a machine's screen. Anything it doesn't show is null. */
export type ResultRead = ScanRead;
interface Jobs { food: FoodGuess; label: LabelRead; scan: ScanRead; photos: { text: string }; result: ResultRead; words: { found: boolean; text: string }; plan: PlanRead }

/** Send pictures (or a PDF) to be read. They aren't stored by the app or its server. `words` says
    what's wanted, and `text` is a file that's only words, for the jobs that take one. */
export async function read<J extends keyof Jobs>(job: J, files: Blob[], words = "", text = ""): Promise<Jobs[J]> {
  const sent = await Promise.all(files.map(async (f) => ({ type: f.type, data: await base64(f) })));
  const { ok, json } = await callServer<{ result: Jobs[J] }>("/api/read", "POST", { job, files: sent, note: words, ...(text ? { text } : {}) }, "The photo reader");
  note(json); emit();
  if (!json || json.code === "not_configured") throw new Error("This uses the coach, which isn't set up yet. You can still type it in.");
  if (!ok) throw new Error(json.message || "That couldn't be read. Try again.");
  return json.result;
}
function base64(f: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error("That file couldn't be opened."));
    r.readAsDataURL(f);
  });
}
