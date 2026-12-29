/* The coach's server side: takes the conversation, asks Claude for one reply (which can
   include proposals, see tools.js) and hands it back. Logins, the daily limit and costs are
   looked after in claude.js. It never changes your data. The app does that, after you confirm.

   If Claude wants to see more of what's been logged, the reply is just what it wants (`look`).
   The app adds that to `context` and asks again, twice at most. */
import { randomUUID } from "node:crypto";
import { askClaude, begin, keepAlive } from "./claude.js";
import { MAX_CONTEXT_CHARS } from "./config.js";
import { block, nameOf, readFiles, weigh } from "./files.js";
import { fail, json } from "./login.js";
import { SYSTEM, buildTools, tidy } from "./tools.js";

const ids = (v, re) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && re.test(x)).slice(0, 200) : []);

const MOST_LOOKS = 2, MOST_FILES = 6, MAX_PAPER = 60000;

/** Check and tidy what the app sent. Returns null if it isn't usable. A message can come with
    photos and PDFs (`files`) and with files that are only words, like a spreadsheet (`papers`). */
export function readRequest(body) {
  if (!body || !Array.isArray(body.messages) || typeof body.context !== "string" || body.context.length > MAX_CONTEXT_CHARS) return null;
  const sent = body.messages.slice(-14).map((m) => ({ role: m?.role === "assistant" ? "assistant" : "user", text: String(m?.text || "").trim(), files: m?.role !== "assistant" && Array.isArray(m?.files) ? m.files : [] }));
  if (sent.some((m) => m.text.length > 6000)) return null;
  const isPaper = (f) => typeof f?.text === "string", all = sent.flatMap((m) => m.files);
  if (!readFiles(all.filter((f) => !isPaper(f)), MOST_FILES) || all.reduce((n, f) => n + (isPaper(f) ? f.text.length : 0), 0) > MAX_PAPER) return null;
  const messages = sent.filter((m) => m.text).map(({ role, text, files }) => {
    const pictures = readFiles(files.filter((f) => !isPaper(f)), MOST_FILES), papers = files.filter(isPaper).map((f) => ({ name: nameOf(f), text: f.text }));
    return { role, content: text, ...(pictures?.length ? { files: pictures } : {}), ...(papers.length ? { papers } : {}) };
  });
  while (messages.length && messages[0].role === "assistant") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") return null;
  const c = body.catalogue || {};
  return {
    messages, context: body.context, deep: body.deep === true, looks: Math.min(MOST_LOOKS, Math.max(0, Math.trunc(Number(body.looks)) || 0)),
    catalogue: { sessions: ids(c.sessions, /^[a-z0-9-]{1,60}$/), targets: ids(c.targets, /^[a-z0-9-]{1,60}\/[a-z0-9-]{1,60}$/), phases: ids(c.phases, /^[a-z0-9-]{1,60}$/), home: ids(c.home, /^[a-z0-9-]{1,30}$/) },
  };
}
/** The conversation as Claude takes it: what the app knows goes with the last message, just before it. */
export function conversation({ messages, context }) {
  return messages.map(({ role, content, files = [], papers = [] }, i) => {
    const before = [
      ...(i === messages.length - 1 ? [{ type: "text", text: "<app_data>\n" + context + "\n</app_data>" }] : []), ...files.map(block),
      ...papers.map((p) => ({ type: "text", text: "<file name=\"" + p.name + "\">\n" + p.text.replace(/<\/file/gi, "< /file") + "\n</file>" })),
    ];
    return { role, content: before.length ? [...before, { type: "text", text: content }] : content };
  });
}

/** Claude's reply → the text and cards the app shows. */
export function readReply(msg, tools = []) {
  if (msg.stop_reason === "refusal") return { text: "I can't help with that one. Try asking it a different way.", actions: [] };
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n\n").trim();
  // Only trust proposals from a reply that finished properly.
  const calls = msg.stop_reason === "tool_use" ? msg.content.filter((b) => b.type === "tool_use") : [];
  const look = tools.find((t) => t.name === "look_up"), wants = look ? calls.filter((b) => b.name === "look_up").slice(0, 4).map((b) => tidy(look.input_schema, b.input)) : [];
  if (wants.length) return { text: "", actions: [], look: wants };   // it'll say it all again once it's seen them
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
  const { no, tokens } = weigh(req.messages.flatMap((m) => m.files || []));
  if (no) return no;
  return keepAlive(async () => {
    const tools = buildTools(req.catalogue, req.looks);
    const got = await askClaude(who, {
      max_tokens: who.cfg.maxOutput, output_config: { effort: req.deep ? "high" : "medium" },   // deep = writing a whole plan
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      tools, messages: conversation(req),
    }, { mediaTokens: tokens, timeout: 110000 });
    if (got.no) return got.no;
    const reply = readReply(got.msg, tools);
    if (!reply.text && !reply.look) return fail(502, "empty", "The coach's reply didn't come through properly. Try again.");
    return json(200, { ...reply, ...who.money(got.spent) });
  });
}
