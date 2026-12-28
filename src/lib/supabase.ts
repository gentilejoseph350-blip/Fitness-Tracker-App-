/* The one connection to Supabase. Settings come from environment variables
   (VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY) — never hard-coded, never committed.

   Supabase keeps the login session in browser storage. The only other thing kept on the
   phone is in data/phone.ts: unsent entries, and a copy of recent data for no signal. */
import { createClient, isAuthRetryableFetchError, type SupabaseClient } from "@supabase/supabase-js";

const url = (import.meta.env.VITE_SUPABASE_URL || "").trim();
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim();

/** Any request that hasn't answered in this long counts as failed, so the save
    indicator can never sit on "saving…" forever on a bad gym connection. */
export const REQUEST_TIMEOUT_MS = 15000;
/** Photos are bigger, so they get longer. */
const PHOTO_TIMEOUT_MS = 60000;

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
  const timer = setTimeout(() => controller.abort(), String(input instanceof Request ? input.url : input).includes("/storage/v1/") ? PHOTO_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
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

const project = configProblem ? "" : new URL(url).hostname.split(".")[0];
/** Which Supabase project this copy of the app talks to (the first part of its address). */
export const PROJECT = project;
/** Built by Vercel for a branch that isn't the live one. It must use the test project. */
export const TEST_COPY = __TEST_COPY__;
const LOGIN_KEY = "sb-" + project + "-auth-token";   // Supabase's own default name, spelt out

export const supabase: SupabaseClient = createClient(
  configProblem ? "https://not-configured.invalid" : url,
  configProblem ? "not-configured" : key,
  {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: LOGIN_KEY },
    global: { fetch: fetchWithTimeout },
  },
);

export interface Person { id: string; email: string }
/** Who is signed in on this phone, without asking the network. With no signal Supabase
    can't renew an expired login and reports "no session", though you never signed out. */
export function storedPerson(): Person | null {
  try {
    const u = JSON.parse(localStorage.getItem(LOGIN_KEY) || "null")?.user;
    return u?.id ? { id: String(u.id), email: String(u.email || "") } : null;
  } catch { return null; }
}

const watchers = new Set<() => void>();
/** Tells you whenever the person signed in on this phone may have changed. */
export function watchPerson(fn: (p: Person | null) => void): () => void {
  const tell = () => fn(storedPerson());
  const { data } = supabase.auth.onAuthStateChange(tell);
  watchers.add(tell);
  return () => { data.subscription.unsubscribe(); watchers.delete(tell); };
}
/** Sign this phone out. With no signal Supabase can spend half a minute trying to renew an
    expired login first, so don't wait for it: the login goes from the phone either way. */
export async function forgetLogin(): Promise<void> {
  await Promise.race([supabase.auth.signOut({ scope: "local" }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  localStorage.removeItem(LOGIN_KEY);
  watchers.forEach((w) => w());
}

const NO_CONNECTION = /Failed to fetch|NetworkError|Load failed|network connection was lost|appears to be offline|timed out|No signal/i;
/** Did this fail because we couldn't reach the database (rather than it saying no)? */
export function isNoConnection(e: unknown): boolean {
  return isAuthRetryableFetchError(e) || NO_CONNECTION.test(e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e));
}
/** Before every write. Without a login Supabase would send the request as a stranger, so
    stop here with the real reason instead. */
export async function needLogin(): Promise<void> {
  if (navigator.onLine === false) throw new Error("No signal.");
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return;
  if (error && isNoConnection(error)) throw new Error("No signal.");
  throw new Error("You've been signed out. Sign in again and your entries go up. They're kept safe until then.");
}

/** Turn any error into a short message a person can act on. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : (e && typeof e === "object" && "message" in e) ? String((e as { message: unknown }).message) : String(e);
  if (isNoConnection(e)) return "Couldn't reach the database. You may have no signal.";
  if (/JWT expired|invalid JWT|not authenticated/i.test(msg)) return "Your login has expired. Sign in again. Your entries are kept safe until then.";
  return msg;
}
