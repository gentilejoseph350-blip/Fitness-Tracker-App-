/* coachApi.ts — the conversation with the coach, and anything else that asks Claude. */
import { callServer, type Answer } from "./server";
import * as Store from "./store";
import { turnDown, type ChatAction } from "../coach/actions";
import { buildCatalogue, buildContext, recentDecisions } from "../coach/context";

export type CoachStatus = { state: "checking" } | { state: "off" } | { state: "ready"; spent: number; limit: number } | { state: "problem"; message: string };

let status: CoachStatus = { state: "checking" };
let sending = false, building = false;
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
export const getProblem = () => problem;

interface Reply { text?: string; actions?: ChatAction[] }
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

/** Ask for a reply to the conversation as it stands (the last message must be yours). */
export async function ask(): Promise<void> {
  if (sending) return;
  const messages = Store.chatMessages();
  if (messages[messages.length - 1]?.role !== "user") return;
  const who = Store.getUserId();
  sending = true; building = isDeep(messages); problem = null; emit();
  try {
    const { ok, json } = await callServer<Reply>("/api/chat", "POST", {
      messages: messages.slice(-14).map((m) => ({ role: m.role, text: m.text })),
      context: buildContext().slice(0, 48000) + recentDecisions(messages).slice(0, 12000), catalogue: buildCatalogue(), deep: building,
    });
    note(json);
    if (json && !ok && json.code !== "not_configured") problem = json.message || "The coach couldn't answer.";
    else if (json && ok && Store.getUserId() === who) {
      const actions = json.actions || [];
      for (const a of actions) if (a.replaces) overtake(a.replaces);
      Store.saveChatMessage(Store.newChatMessage("assistant", json.text || "", actions));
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
export function send(text: string) {
  Store.saveChatMessage(Store.newChatMessage("user", text.trim()));
  void ask();
}

// ---------------- reading a photo or a file ----------------
export interface FoodGuess { items: { name: string; portion: string; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number }[]; unsure: string }
export interface LabelRead { found: boolean; name: string; brand: string; per: "100g" | "100ml" | "serving"; kcal: number | null; protein_g: number | null; carbs_g: number | null; fat_g: number | null; serving_name: string; serving_amount: number | null }
export interface ScanRead { found: boolean; date: string; converted: boolean; [number: string]: number | string | boolean | null }
interface Jobs { food: FoodGuess; label: LabelRead; scan: ScanRead; photos: { text: string } }

/** Send pictures (or a PDF) to be read. They aren't stored by the app or its server. */
export async function read<J extends keyof Jobs>(job: J, files: Blob[], words = ""): Promise<Jobs[J]> {
  const sent = await Promise.all(files.map(async (f) => ({ type: f.type, data: await base64(f) })));
  const { ok, json } = await callServer<{ result: Jobs[J] }>("/api/read", "POST", { job, files: sent, note: words }, "The photo reader");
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
