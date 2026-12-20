/* The one connection to Supabase. Settings come from environment variables
   (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY) — never hard-coded, never committed.

   Supabase keeps the login session in browser storage. That is the ONLY thing this app
   stores in the browser; all training data lives in the database. */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();

/** Any request that hasn't answered in this long counts as failed, so the save
    indicator can never sit on "saving…" forever on a bad gym connection. */
export const REQUEST_TIMEOUT_MS = 15000;

function looksSecret(k: string): boolean {
  if (k.startsWith("sb_secret_")) return true;
  // Older-style keys are JWTs; the secret one carries role "service_role".
  const parts = k.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
      return payload && payload.role === "service_role";
    } catch { return false; }
  }
  return false;
}

export const configProblem: string | null =
  !url || !key ? "The app isn't connected to a database yet: VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are not set."
  : !/^https:\/\/.+/.test(url) ? "VITE_SUPABASE_URL must start with https://"
  : looksSecret(key) ? "VITE_SUPABASE_PUBLISHABLE_KEY is set to the SECRET (service_role) key. That key must never be used in the app — replace it with the publishable (anon) key, and rotate the secret key in Supabase."
  : null;

function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const outer = init?.signal;
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return fetch(input, { ...init, signal: controller.signal })
    .catch((e) => {
      if (controller.signal.aborted) throw new Error("No answer from the database (timed out). Check your connection.");
      throw e;
    })
    .finally(() => clearTimeout(timer));
}

export const supabase: SupabaseClient = createClient(
  configProblem ? "https://not-configured.invalid" : url,
  configProblem ? "not-configured" : key,
  {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    global: { fetch: fetchWithTimeout },
  },
);

/** Turn any error into a short message a person can act on. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : (e && typeof e === "object" && "message" in e) ? String((e as { message: unknown }).message) : String(e);
  if (/Failed to fetch|NetworkError|Load failed|network connection was lost|internet connection appears to be offline/i.test(msg)) {
    return "Couldn't reach the database — you may be offline.";
  }
  if (/JWT expired|invalid JWT|not authenticated/i.test(msg)) return "Your login has expired — sign in again (your typed values are kept until then).";
  return msg;
}
