/* Stand-ins for the two services the chat's server talks to: Supabase (who is this, and
   what has today cost?) and the Claude API. The real database functions are tested in
   supabase/tests/fat2fit_test.sql. */
import http from "node:http";
import { randomUUID } from "node:crypto";

export function startFakeCoach(port, user) {
  const state = { spent: 0, holds: new Map(), requests: [], reply: null, httpError: null };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
    const send = (status, o) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    const signedIn = /^Bearer eyJ/.test(req.headers.authorization || "");
    const path = new URL(req.url, "http://x").pathname;
    const total = () => state.spent + [...state.holds.values()].reduce((a, b) => a + b, 0);

    if (path === "/auth/v1/user") return signedIn ? send(200, { ...user, aud: "authenticated" }) : send(401, { code: 401, msg: "invalid JWT" });
    if (path.startsWith("/rest/v1/rpc/") && !signedIn) return send(401, { code: "42501", message: "no" });
    if (path === "/rest/v1/rpc/chat_spent_today") return send(200, total());
    if (path === "/rest/v1/rpc/chat_reserve") {
      if (total() + body.p_micros > body.p_cap_micros) return send(200, null);
      const id = randomUUID(); state.holds.set(id, body.p_micros); return send(200, id);
    }
    if (path === "/rest/v1/rpc/chat_settle") { state.holds.delete(body.p_id); state.spent += body.p_micros; return send(200, null); }
    if (path === "/v1/messages") {
      state.requests.push({ headers: req.headers, body });
      if (state.httpError) return send(state.httpError, { type: "error", error: { type: "error", message: "test" } });
      const content = state.reply;
      return send(200, { id: "msg_1", type: "message", role: "assistant", model: body.model, content,
        stop_reason: content.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 5000, output_tokens: 200 } });
    }
    send(404, { message: "unknown " + path });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ state, server })));
}
