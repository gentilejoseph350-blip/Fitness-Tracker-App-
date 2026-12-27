/* The chat's server side. For each message it:
   1. checks the login with Supabase, using your own login token and the public key only
      (the Supabase secret key is not used anywhere),
   2. sets money aside against today's limit, in the database, before calling Claude,
   3. asks Claude for one reply, which can include proposals (see tools.js),
   4. records the real cost.
   It never changes training data. The app does that, after you confirm. */
import { randomUUID } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { MAX_CONTEXT_CHARS, MAX_OUTPUT_TOKENS, costMicros, readConfig, worstCaseMicros } from "./config.js";
import { SYSTEM, buildTools, cleanEffort } from "./tools.js";

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const fail = (status, code, message) => json(status, { code, message });

const ids = (v, re) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && re.test(x)).slice(0, 200) : []);

/** Check and tidy what the app sent. Returns null if it isn't usable. */
export function readRequest(body) {
  if (!body || !Array.isArray(body.messages) || typeof body.context !== "string" || body.context.length > MAX_CONTEXT_CHARS) return null;
  let messages = body.messages.slice(-14).map((m) => ({ role: m?.role === "assistant" ? "assistant" : "user", content: String(m?.text || "").trim() }));
  if (messages.some((m) => m.content.length > 6000)) return null;
  messages = messages.filter((m) => m.content);
  while (messages.length && messages[0].role === "assistant") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") return null;
  const c = body.catalogue || {};
  return { messages, context: body.context, catalogue: { sessions: ids(c.sessions, /^[a-z0-9-]{1,60}$/), targets: ids(c.targets, /^[a-z0-9-]{1,60}\/[a-z0-9-]{1,60}$/), phases: ids(c.phases, /^[a-z0-9-]{1,60}$/) } };
}

/** Claude's reply → the text and cards the app shows. */
export function readReply(msg) {
  if (msg.stop_reason === "refusal") return { text: "I can't help with that one. Try asking it a different way.", actions: [] };
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n\n").trim();
  // Only trust proposals from a reply that finished properly.
  const calls = msg.stop_reason === "tool_use" ? msg.content.filter((b) => b.type === "tool_use") : [];
  const actions = calls.map((b) => ({ ...cleanEffort(b.input), id: randomUUID(), type: b.name, status: "proposed" }));
  if (msg.stop_reason === "schema_enforcement_failed") return { text: "", actions: [] }; // unusable: the app offers "Ask again"
  if (msg.stop_reason === "max_tokens") return { text: text ? text + "\n\n(That reply was cut short.)" : "", actions: [] };
  return { text: text || (actions.length ? "Here's what I've got. Check it and confirm." : ""), actions };
}

export async function handle(request, env) {
  const cfg = readConfig(env);
  if (!cfg.supabaseUrl || !cfg.supabaseKey) return fail(503, "not_configured", "The coach isn't set up yet.");

  // 1. Who is asking?
  const token = /^Bearer (.+)$/.exec(request.headers.get("authorization") || "")?.[1];
  if (!token) return fail(401, "sign_in", "Sign in to use the coach.");
  const db = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { authorization: "Bearer " + token } },
  });
  const who = await db.auth.getUser(token).catch(() => null);
  if (!who?.data?.user) {
    return who?.error?.status && who.error.status < 500 ? fail(401, "sign_in", "Your login has expired. Sign in again.") : fail(502, "database", "Couldn't check your login. Try again in a moment.");
  }
  if (!cfg.apiKey) return fail(503, "not_configured", "The coach isn't set up yet.");

  const spent = await db.rpc("chat_spent_today");
  if (spent.error) return dbProblem(spent.error);
  const money = (micros) => ({ spent: Number(micros) / 1e6, limit: cfg.limitUsd });
  if (request.method === "GET") return json(200, money(spent.data));

  const req = readRequest(await request.json().catch(() => null));
  if (!req) return fail(400, "bad_request", "That message couldn't be read. It may be too long.");

  // 2. Set the most this could cost aside, or stop here.
  const tools = buildTools(req.catalogue);
  const last = req.messages.length - 1;
  const messages = req.messages.map((m, i) => (i === last ? { role: "user", content: [{ type: "text", text: "<app_data>\n" + req.context + "\n</app_data>" }, { type: "text", text: m.content }] } : m));
  const cap = Math.round(cfg.limitUsd * 1e6);
  const chars = JSON.stringify([SYSTEM, tools, messages]).length;
  const hold = await db.rpc("chat_reserve", { p_micros: worstCaseMicros(cfg.price, chars), p_cap_micros: cap, p_model: cfg.model });
  if (hold.error) return dbProblem(hold.error);
  if (!hold.data) return fail(429, "daily_limit", "That's today's chat limit reached ($" + cfg.limitUsd.toFixed(2) + "). It resets at midnight. You can still log everything by hand.");
  const settle = (micros, u = {}) => db.rpc("chat_settle", { p_id: hold.data, p_micros: micros, p_in: u.input_tokens || 0, p_out: u.output_tokens || 0 });

  // 3. Ask Claude. No automatic retries, so one message can never be paid for twice.
  let msg;
  try {
    const claude = new Anthropic({ apiKey: cfg.apiKey, maxRetries: 0, timeout: 50000 });
    msg = await claude.messages.create({
      model: cfg.model, max_tokens: MAX_OUTPUT_TOKENS, output_config: { effort: "medium" },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      ...(tools.length ? { tools } : {}), messages,
    });
  } catch (e) {
    const s = e instanceof Anthropic.APIError ? e.status : undefined;
    console.error("Claude request failed:", s ?? "no answer", e?.error?.error?.type || e?.name); // never logs the message or the key
    if (s && s !== 504) await settle(0); // turned away before any work was done, so nothing was charged. A timeout keeps the money set aside.
    if (s === 401 || s === 403) return fail(502, "bad_key", "Claude didn't accept the API key. Check ANTHROPIC_API_KEY in Vercel.");
    if (s === 402) return fail(502, "billing", "There's a billing problem on your Claude API account. Check your credit in the Claude Console.");
    if (s === 404) return fail(502, "bad_model", "Claude doesn't recognise the model “" + cfg.model + "”. Check CHAT_MODEL in Vercel.");
    if (s === 429) return fail(502, "busy", "Claude is turning requests away, either because it's busy or because your account's spending limit is reached. Try again in a minute.");
    if (s === 400) return fail(502, "rejected", "Claude rejected the request. Check your API credit in the Claude Console, then try again.");
    return fail(502, "busy", "Claude didn't answer. Try again in a minute.");
  }

  // 4. Record the real cost and reply.
  const cost = costMicros(cfg.price, msg.usage);
  await settle(cost, msg.usage);
  const reply = readReply(msg);
  if (!reply.text) return fail(502, "empty", "The coach's reply didn't come through properly. Try again.");
  return json(200, { ...reply, ...money(Number(spent.data) + cost) });
}

function dbProblem(error) {
  if (error.code === "42501") return fail(403, "not_owner", "This account can't use the coach.");
  if (error.code === "PGRST202" || error.code === "42883") return fail(503, "needs_update", "The database update hasn't been run yet, so the coach can't check its daily limit.");
  console.error("Database check failed:", error.code || error.message);
  return fail(502, "database", "Couldn't check today's chat limit. Try again in a moment.");
}
