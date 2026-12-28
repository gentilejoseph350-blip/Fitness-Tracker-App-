/* The coach's server side: takes the conversation, asks Claude for one reply (which can
   include proposals, see tools.js) and hands it back. Logins, the daily limit and costs are
   looked after in claude.js. It never changes your data. The app does that, after you confirm. */
import { randomUUID } from "node:crypto";
import { askClaude, begin, keepAlive } from "./claude.js";
import { MAX_CONTEXT_CHARS } from "./config.js";
import { fail, json } from "./login.js";
import { SYSTEM, buildTools, tidy } from "./tools.js";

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
  return { messages, context: body.context, catalogue: { sessions: ids(c.sessions, /^[a-z0-9-]{1,60}$/), targets: ids(c.targets, /^[a-z0-9-]{1,60}\/[a-z0-9-]{1,60}$/), phases: ids(c.phases, /^[a-z0-9-]{1,60}$/), home: ids(c.home, /^[a-z0-9-]{1,30}$/) }, deep: body.deep === true };
}

/** Claude's reply → the text and cards the app shows. */
export function readReply(msg, tools = []) {
  if (msg.stop_reason === "refusal") return { text: "I can't help with that one. Try asking it a different way.", actions: [] };
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n\n").trim();
  // Only trust proposals from a reply that finished properly.
  const calls = msg.stop_reason === "tool_use" ? msg.content.filter((b) => b.type === "tool_use") : [];
  const actions = calls.flatMap((b) => { const t = tools.find((x) => x.name === b.name); return t ? [{ ...tidy(t.input_schema, b.input), id: randomUUID(), type: b.name, status: "proposed" }] : []; });
  if (msg.stop_reason === "schema_enforcement_failed") return { text: "", actions: [] }; // unusable: the app offers "Ask again"
  if (msg.stop_reason === "max_tokens") return { text: text ? text + "\n\n(That reply was cut short.)" : "", actions: [] };
  return { text: text || (actions.length ? "Here's what I've got. Check it and confirm." : ""), actions };
}

export async function handle(request, env) {
  const who = await begin(request, env);
  if (who.no) return who.no;
  if (request.method === "GET") return json(200, who.money(who.spent));
  const req = readRequest(await request.json().catch(() => null));
  if (!req) return fail(400, "bad_request", "That message couldn't be read. It may be too long.");
  return keepAlive(async () => {
    const tools = buildTools(req.catalogue), last = req.messages.length - 1;
    const got = await askClaude(who, {
      max_tokens: who.cfg.maxOutput, output_config: { effort: req.deep ? "high" : "medium" },   // deep = writing a whole plan
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      tools,
      messages: req.messages.map((m, i) => (i === last ? { role: "user", content: [{ type: "text", text: "<app_data>\n" + req.context + "\n</app_data>" }, { type: "text", text: m.content }] } : m)),
    }, { timeout: 110000 });
    if (got.no) return got.no;
    const reply = readReply(got.msg, tools);
    if (!reply.text) return fail(502, "empty", "The coach's reply didn't come through properly. Try again.");
    return json(200, { ...reply, ...who.money(got.spent) });
  });
}
