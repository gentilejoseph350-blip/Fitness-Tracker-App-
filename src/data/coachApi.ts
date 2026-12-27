/* coachApi.ts — talks to our own small server (/api/chat). The Claude API key lives there
   and only there; this file never sees it. The login token proves who is asking. */
import { supabase } from "../lib/supabase";
import * as Store from "./store";
import { buildCatalogue, buildContext, recentDecisions, type ChatAction } from "../lib/coach";

export type CoachStatus = { state: "checking" } | { state: "off" } | { state: "ready"; spent: number; limit: number } | { state: "problem"; message: string };
const TIMEOUT_MS = 75000;

let status: CoachStatus = { state: "checking" };
let sending = false;
let problem: string | null = null;
const listeners = new Set<() => void>();
let tick = 0;
function emit() { tick++; listeners.forEach((l) => l()); }
export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getTick = () => tick;
export const getStatus = () => status;
export const isSending = () => sending;
export const getProblem = () => problem;

interface Reply { text?: string; actions?: ChatAction[]; spent?: number; limit?: number; code?: string; message?: string }

async function call(method: "GET" | "POST", body?: unknown): Promise<{ http: number; json: Reply | null }> {
  if (navigator.onLine === false) throw new Error("No signal. The coach needs a connection.");
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in again to use the coach.");
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const r = await fetch("/api/chat", {
      method, signal: stop.signal, cache: "no-store",
      headers: { authorization: "Bearer " + token, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = /json/.test(r.headers.get("content-type") || "") ? ((await r.json()) as Reply) : null;
    return { http: r.status, json };
  } catch {
    throw new Error(stop.signal.aborted ? "The coach took too long to answer." : "Couldn't reach the coach. You may be offline.");
  } finally { clearTimeout(timer); }
}

export async function checkStatus(): Promise<void> {
  try {
    const { http, json } = await call("GET");
    status = !json || json.code === "not_configured" ? { state: "off" }
      : http === 200 ? { state: "ready", spent: json.spent || 0, limit: json.limit || 0 }
      : { state: "problem", message: json.message || "The coach isn't available right now." };
  } catch (e) { status = { state: "problem", message: (e as Error).message }; }
  emit();
}

/** Ask for a reply to the conversation as it stands (the last message must be yours). */
export async function ask(): Promise<void> {
  if (sending) return;
  const messages = Store.chatMessages();
  if (messages[messages.length - 1]?.role !== "user") return;
  const who = Store.getUserId();
  sending = true; problem = null; emit();
  try {
    const { http, json } = await call("POST", {
      messages: messages.slice(-14).map((m) => ({ role: m.role, text: m.text })),
      context: buildContext() + recentDecisions(messages), catalogue: buildCatalogue(),
    });
    if (!json || json.code === "not_configured") status = { state: "off" };
    else if (http !== 200) problem = json.message || "The coach couldn't answer.";
    else if (Store.getUserId() === who) {
      if (json.limit != null) status = { state: "ready", spent: json.spent || 0, limit: json.limit };
      Store.saveChatMessage(Store.newChatMessage("assistant", json.text || "", json.actions || []));
    }
  } catch (e) { problem = (e as Error).message; }
  sending = false; emit();
}
export function send(text: string) {
  Store.saveChatMessage(Store.newChatMessage("user", text.trim()));
  void ask();
}
