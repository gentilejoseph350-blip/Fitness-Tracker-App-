/* What every request to Claude goes through, whoever it's from (the coach, or a photo to read):
   1. check the login (login.js),
   2. set money aside against today's limit, in the database, before calling Claude,
   3. ask once. No automatic retries, so nothing can be paid for twice,
   4. record what it really cost. */
import Anthropic from "@anthropic-ai/sdk";
import { costMicros, readConfig, worstCaseMicros } from "./config.js";
import { checkLogin, dbProblem, fail } from "./login.js";

/** Who is asking, and what has today cost so far? `no` is the answer to send if they can't. */
export async function begin(request, env) {
  const cfg = readConfig(env), who = await checkLogin(request, cfg);
  if (who.no) return who;
  if (!cfg.apiKey) return { no: fail(503, "not_configured", "The coach isn't set up yet.") };
  return { cfg, ...who, money: (micros) => ({ spent: Number(micros) / 1e6, limit: cfg.limitUsd }) };
}

/** Take the strict shapes off a request: the plain version of the same question. */
function relaxed({ tools, output_config, ...rest }) {
  const { format: _shape, ...config } = output_config || {};
  return { ...rest, ...(tools ? { tools: tools.map(({ strict: _strict, ...t }) => t) } : {}), output_config: config };
}

const refused = new Set();   // shapes Claude has turned down since this server started, so it's only asked once
/** One question to Claude. `ask` is the request without its model; `mediaTokens` is the most
    its pictures and PDFs could count for. Returns { msg, cost } or { no: the answer to send }. */
export async function askClaude({ cfg, db, spent }, ask, { mediaTokens = 0, timeout = 50000 } = {}) {
  const words = JSON.stringify([ask.system, ask.tools, ask.messages], (k, v) => (k === "data" ? undefined : v)).length;
  const cap = Math.round(cfg.limitUsd * 1e6), most = (media) => worstCaseMicros(cfg.price, words, ask.max_tokens, media);
  const hold = await db.rpc("chat_reserve", { p_micros: most(mediaTokens), p_cap_micros: cap, p_model: cfg.model });
  if (hold.error) return { no: dbProblem(hold.error) };
  if (!hold.data && mediaTokens && spent + most(0) <= cap) return { no: fail(429, "daily_limit", "There isn't enough left of today's coach limit to read that. Send fewer pages or photos, or try again after midnight.") };
  if (!hold.data) return { no: fail(429, "daily_limit", "That's today's coach limit reached ($" + cfg.limitUsd.toFixed(2) + "). It resets at midnight. You can still log everything by hand.") };
  const settle = (micros, u = {}) => db.rpc("chat_settle", { p_id: hold.data, p_micros: micros, p_in: u.input_tokens || 0, p_out: u.output_tokens || 0 });

  const claude = new Anthropic({ apiKey: cfg.apiKey, maxRetries: 0, timeout });
  const send = (q) => claude.messages.create({ model: cfg.model, ...q }), kind = ask.tools ? "tools" : "answer";
  let msg;
  try {
    try { msg = await send(refused.has(kind) ? relaxed(ask) : ask); } catch (e) {
      // Claude couldn't use our shapes (nothing is charged for that). Ask without them: the app
      // checks everything itself anyway.
      if (!(e instanceof Anthropic.APIError) || e.status !== 400 || !/schema|strict|compil|format/i.test(e.message) || /credit|billing/i.test(e.message)) throw e;
      console.error("Claude refused the strict shapes, asking without them.");
      refused.add(kind);
      msg = await send(relaxed(ask));
    }
  } catch (e) {
    const s = e instanceof Anthropic.APIError ? e.status : undefined;
    console.error("Claude request failed:", s ?? "no answer", e?.error?.error?.type || e?.name); // never logs the message or the key
    if (s && s !== 504) await settle(0); // turned away before any work was done, so nothing was charged. A timeout keeps the money set aside.
    if (s === 401 || s === 403) return { no: fail(502, "bad_key", "Claude didn't accept the API key. Check ANTHROPIC_API_KEY in Vercel.") };
    if (s === 402) return { no: fail(502, "billing", "There's a billing problem on your Claude API account. Check your credit in the Claude Console.") };
    if (s === 404) return { no: fail(502, "bad_model", "Claude doesn't recognise the model “" + cfg.model + "”. Check CHAT_MODEL in Vercel.") };
    if (s === 413) return { no: fail(502, "too_big", "That's too big to send. Try a smaller photo or file.") };
    if (s === 429) return { no: fail(502, "busy", "Claude is turning requests away, either because it's busy or because your account's spending limit is reached. Try again in a minute.") };
    if (s === 400) return { no: fail(502, "rejected", "Claude rejected the request. Check your API credit in the Claude Console, then try again.") };
    return { no: fail(502, "busy", "Claude didn't answer. Try again in a minute.") };
  }
  const cost = costMicros(cfg.price, msg.usage);
  await settle(cost, msg.usage);
  return { msg, spent: spent + cost };
}

/** Phones and networks can give up on a request that stays silent for a minute. If the answer
    isn't ready quickly, start replying with spaces (which JSON ignores) until it is. Then the
    status can't change any more, so the app looks for `code` to tell when something failed. */
export async function keepAlive(work, quietMs = 15000) {
  let done = false;
  const answer = work().catch((e) => { console.error("Request failed:", e?.name); return fail(500, "broken", "Something went wrong on the server. Try again."); }).finally(() => { done = true; });
  const quick = await Promise.race([answer, new Promise((r) => setTimeout(r, quietMs))]);
  if (quick) return quick;
  const space = new TextEncoder().encode(" ");
  let timer;
  const body = new ReadableStream({
    async start(c) {
      if (!done) { c.enqueue(space); timer = setInterval(() => c.enqueue(space), quietMs); }
      const text = await (await answer).text();
      clearInterval(timer);
      try { c.enqueue(new TextEncoder().encode(text)); c.close(); } catch { /* the phone hung up */ }
    },
    cancel() { clearInterval(timer); },
  });
  return new Response(body, { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
