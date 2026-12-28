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
  const db = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { authorization: "Bearer " + token } },
  });
  const who = await db.auth.getUser(token).catch(() => null);
  if (!who?.data?.user) {
    return { no: who?.error?.status && who.error.status < 500 ? fail(401, "sign_in", "Your login has expired. Sign in again.") : fail(502, "database", "Couldn't check your login. Try again in a moment.") };
  }
  const spent = await db.rpc("chat_spent_today");
  if (spent.error) return { no: dbProblem(spent.error, what) };
  return { db, spent: Number(spent.data) };
}

export function dbProblem(error, what = "the coach") {
  if (error.code === "42501") return fail(403, "not_owner", "This account can't use " + what + ".");
  if (error.code === "PGRST202" || error.code === "42883") return fail(503, "needs_update", "The database update hasn't been run yet, so the app can't check who you are.");
  console.error("Database check failed:", error.code || error.message);
  return fail(502, "database", "Couldn't check your account. Try again in a moment.");
}
