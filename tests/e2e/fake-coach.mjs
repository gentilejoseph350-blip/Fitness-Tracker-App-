/* Stand-ins for the two services the chat's server talks to: Supabase (who is this, and
   what has today cost?) and the Claude API. The real database functions are tested in
   supabase/tests/fat2fit_test.sql. */
import http from "node:http";
import { randomUUID } from "node:crypto";

export function startFakeCoach(port, user) {
  const state = { spent: 0, holds: new Map(), requests: [], /** Replies to give first, before `reply`. */ first: [], wait: 0, reply: null, httpError: null, reads: [], readReply: null, scans: [], scanReply: null, looks: [], photosReply: "", results: [], resultReply: null, words: [], wordsReply: null, plans: [], planReply: null, loginSays: null };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
    const send = (status, o) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    // As strict as the real Supabase: "Bearer", one token, nothing after it.
    const signedIn = /^Bearer eyJ[^\s,]*$/.test(req.headers.authorization || "");
    const path = new URL(req.url, "http://x").pathname;
    const total = () => state.spent + [...state.holds.values()].reduce((a, b) => a + b, 0);

    if (path === "/auth/v1/user" && state.loginSays) return send(...state.loginSays);
    if (path === "/auth/v1/user" && /^Bearer [^\s,]+$/.test(req.headers.authorization || "") && !signedIn) return send(403, { code: 403, error_code: "bad_jwt", msg: "invalid JWT" });
    if (path === "/auth/v1/user") return signedIn ? send(200, { ...user, aud: "authenticated" }) : send(401, { code: 401, error_code: "no_authorization", msg: "This endpoint requires a valid Bearer token" });
    if (path.startsWith("/rest/v1/rpc/") && !signedIn) return send(401, { code: "42501", message: "no" });
    if (path === "/rest/v1/rpc/chat_spent_today") return send(200, total());
    if (path === "/rest/v1/rpc/chat_reserve") {
      if (total() + body.p_micros > body.p_cap_micros) return send(200, null);
      const id = randomUUID(); state.holds.set(id, body.p_micros); return send(200, id);
    }
    if (path === "/rest/v1/rpc/chat_settle") { state.holds.delete(body.p_id); state.spent += body.p_micros; return send(200, null); }
    // A picture to read, rather than a chat (which has tools). Each kind is kept apart, so all can be tested at once.
    if (path === "/v1/messages" && !body.tools) {
      const [seen, reply] = [[/body composition/, "scans", "scanReply"], [/progress photos/, "looks", "photosReply"], [/copy one result/, "results", "resultReply"], [/filling in a box/, "words", "wordsReply"], [/./, "reads", "readReply"]].find(([re]) => re.test(body.system)).slice(1);
      state[seen].push(body);
      const answer = state[reply], text = typeof answer === "string" ? answer : JSON.stringify(answer);
      return send(200, { id: "msg_2", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 2000, output_tokens: 300 } });
    }
    // A whole plan to copy out comes back as a tool call, because of its size.
    if (path === "/v1/messages" && body.tools[0].name === "copy_plan") {
      state.plans.push(body);
      const content = state.planReply ? [{ type: "tool_use", id: "toolu_plan", name: "copy_plan", input: state.planReply }] : [{ type: "text", text: "There's no plan in that." }];
      return send(200, { id: "msg_3", type: "message", role: "assistant", model: body.model, content, stop_reason: state.planReply ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 4000, output_tokens: 1500 } });
    }
    if (path === "/v1/messages") {
      state.requests.push({ headers: req.headers, body });
      if (state.httpError) return send(state.httpError, { type: "error", error: { type: "error", message: "test" } });
      const content = state.first.shift() || state.reply;
      if (state.wait) await new Promise((r) => setTimeout(r, state.wait));
      return send(200, { id: "msg_1", type: "message", role: "assistant", model: body.model, content,
        stop_reason: content.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 200 } });
    }
    send(404, { message: "unknown " + path });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ state, server })));
}
