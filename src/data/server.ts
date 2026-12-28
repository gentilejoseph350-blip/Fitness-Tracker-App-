/* server.ts — how the app talks to our own small server (/api/…). The Claude and Garmin keys
   live there and only there; this file never sees them. Your login token proves who's asking. */
import { supabase } from "../lib/supabase";

export interface Answer { code?: string; message?: string; spent?: number; limit?: number }

/** One request. A long answer starts with an ordinary "OK", so `code` says if it failed. */
export async function callServer<T>(path: string, method: "GET" | "POST", body?: unknown, what = "The coach"): Promise<{ ok: boolean; json: (T & Answer) | null }> {
  const it = what.replace(/^The /, "the ");
  if (navigator.onLine === false) throw new Error("No signal. " + what + " needs a connection.");
  const { data } = await supabase.auth.getSession(), token = data.session?.access_token;
  if (!token) throw new Error("Sign in again to use " + it + ".");
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 125000);
  try {
    const r = await fetch(path, {
      method, signal: stop.signal, cache: "no-store",
      headers: { authorization: "Bearer " + token, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 413) return { ok: false, json: { code: "too_big", message: "That's too big to send. Try a smaller photo or file." } as T & Answer };
    const json = /json/.test(r.headers.get("content-type") || "") ? ((await r.json()) as T & Answer) : null;
    return { ok: r.ok && !!json && !json.code, json };
  } catch {
    throw new Error(stop.signal.aborted ? what + " took too long to answer. Try again." : "Couldn't reach " + it + ". You may be offline.");
  } finally { clearTimeout(timer); }
}
