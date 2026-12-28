/* Who's asking? Every request to our own server starts here.
   Your login token is checked with Supabase, using the public key only (the Supabase secret key
   is not used anywhere). Then the database says whether this is the one account the app belongs
   to, and what the coach has cost so far today. */
import { createClient } from "@supabase/supabase-js";

export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
export const fail = (status, code, message) => json(status, { code, message });

/** `what` is what they're trying to use, for the messages. `no` is the answer to send if they can't. */
export async function checkLogin(request, { supabaseUrl, supabaseKey }, what = "the coach") {
  if (!supabaseUrl || !supabaseKey) return { no: fail(503, "not_configured", what.replace(/^./, (c) => c.toUpperCase()) + " isn't set up yet.") };
  const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "")?.[1];
  if (!token) return { no: fail(401, "sign_in", "Sign in to use " + what + ".") };
  // Supabase's library rewrites some errors, so keep what Supabase really answered.
  let said = null;
  const listen = async (...args) => {
    const r = await fetch(...args);
    if (!r.ok) { const b = await r.clone().json().catch(() => null), code = b?.error_code || b?.code; said = { status: r.status, code: /^[a-z][a-z0-9_]{0,60}$/i.test(code) ? code : "" }; }
    return r;
  };
  const db = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    // Capital A matters. Supabase's library adds its own "Authorization", so a small "a" sent the
    // login twice in one header, and Supabase turned every request away.
    global: { headers: { Authorization: "Bearer " + token }, fetch: listen },
  });
  const who = await db.auth.getUser(token).catch((error) => ({ error }));
  if (!who.data?.user) return { no: loginProblem(who.error, said) };
  const spent = await db.rpc("chat_spent_today");
  if (spent.error) return { no: dbProblem(spent.error, what) };
  return { db, spent: Number(spent.data) };
}

/* Supabase wouldn't say who this is. Its own status and code go in Vercel's log and in the
   message. Its wording doesn't, in case it repeats part of a login or a key. */
const ENDED = ["bad_jwt", "session_not_found", "session_expired", "user_not_found"];
function loginProblem(error, said) {
  const status = said?.status || error?.status || 0, code = said ? said.code : error?.code || "", name = error?.name || "none", ref = " (" + [status || "no answer", code].filter(Boolean).join(" ") + ")";
  const badKey = status < 500 && /api key/i.test(error?.message || "");
  console.error("Supabase login check failed: status=" + (status || "none") + " code=" + (code || "none") + " type=" + name + (badKey ? " (it turned down the API key)" : ""));
  if (badKey) return fail(502, "bad_key", "Supabase turned down the app's key. Check VITE_SUPABASE_PUBLISHABLE_KEY in Vercel, then redeploy." + ref);
  if (ENDED.includes(code)) return fail(401, "sign_in", "Your login has ended. Sign out in Settings, then sign in again." + ref);
  if (status === 429) return fail(503, "busy", "Too many login checks at once. Wait a minute and try again." + ref);
  if (status >= 400 && status < 500) return fail(502, "login_check", "Supabase wouldn't accept the app's login check. This isn't your password or your login, it's a fault to report." + ref);
  return fail(502, "database", "Couldn't reach Supabase to check your login. Try again in a moment." + ref);
}

export function dbProblem(error, what = "the coach") {
  if (error.code === "42501") return fail(403, "not_owner", "This account can't use " + what + ".");
  if (error.code === "PGRST202" || error.code === "42883") return fail(503, "needs_update", "The database update hasn't been run yet, so the app can't check who you are.");
  console.error("Database check failed:", error.code || error.message);
  return fail(502, "database", "Couldn't check your account. Try again in a moment.");
}
