import { describe, expect, test } from "vitest";
// @ts-expect-error plain JavaScript on purpose (see api/chat.js)
import * as config from "../server/config.js";
// @ts-expect-error plain JavaScript
import * as tools from "../server/tools.js";
// @ts-expect-error plain JavaScript
import * as chat from "../server/chat.js";

const cat = { sessions: ["push"], targets: ["push/bench"], phases: ["one"] };
type Schema = { type?: unknown; properties?: Record<string, Schema>; items?: Schema; required?: string[]; additionalProperties?: boolean; anyOf?: unknown };
const walk = (s: Schema, f: (s: Schema) => void) => { f(s); Object.values(s.properties || {}).forEach((x) => walk(x, f)); if (s.items) walk(s.items, f); };

describe("settings and cost", () => {
  test("defaults to the cheapest model and a $0.25 day; a typo can't remove the limit", () => {
    expect(config.readConfig({})).toMatchObject({ model: "claude-haiku-5-5", limitUsd: 0.25, apiKey: "" });
    expect(config.readConfig({ CHAT_DAILY_LIMIT_USD: "lots" }).limitUsd).toBe(0.25);
    expect(config.readConfig({ CHAT_DAILY_LIMIT_USD: "0" }).limitUsd).toBe(0);
    expect(config.readConfig({ CHAT_MODEL: "something-new" }).price[1]).toBeGreaterThan(20);
  });
  test("counts cost in millionths of a dollar, and the worst case is never below the real cost", () => {
    const p = config.readConfig({}).price;
    expect(config.costMicros(p, { input_tokens: 10000, output_tokens: 1000 })).toBe(1500);
    expect(config.worstCaseMicros(p, 40000)).toBeGreaterThan(config.costMicros(p, { input_tokens: 13000, output_tokens: config.MAX_OUTPUT_TOKENS }));
  });
});

describe("what the coach may propose", () => {
  test("every tool fits the API's strict rules", () => {
    const all = tools.buildTools(cat);
    let unions = 0;
    expect(all).toHaveLength(7);
    for (const t of all) {
      expect(t.strict).toBe(true);
      walk(t.input_schema, (s) => {
        if (Array.isArray(s.type) || s.anyOf) unions++;
        if (s.type === "object") { expect(s.additionalProperties).toBe(false); expect(s.required).toEqual(Object.keys(s.properties!)); }
      });
    }
    expect(unions).toBeLessThanOrEqual(16);
    expect(tools.buildTools({ sessions: [], targets: [], phases: [] })).toEqual([]);
  });
  test("proposals only count if the reply finished properly", () => {
    const content = [{ type: "thinking", thinking: "" }, { type: "text", text: "Here" }, { type: "tool_use", name: "log_bodyweight", input: { date: "2027-02-01", kg: 80 } }];
    expect(chat.readReply({ stop_reason: "tool_use", content }).actions[0]).toMatchObject({ type: "log_bodyweight", kg: 80, status: "proposed" });
    for (const stop_reason of ["max_tokens", "schema_enforcement_failed", "refusal"]) expect(chat.readReply({ stop_reason, content }).actions).toEqual([]);
  });
  test("requests that are too long, empty or malformed are turned away", () => {
    const ok = { messages: [{ role: "assistant", text: "hi" }, { role: "user", text: "hello" }], context: "x", catalogue: cat };
    expect(chat.readRequest(ok).messages).toEqual([{ role: "user", content: "hello" }]);
    expect(chat.readRequest({ ...ok, context: "x".repeat(60001) })).toBeNull();
    expect(chat.readRequest({ ...ok, messages: [{ role: "user", text: "x".repeat(6001) }] })).toBeNull();
    expect(chat.readRequest({ ...ok, messages: [{ role: "assistant", text: "hi" }] })).toBeNull();
    expect(chat.readRequest(null)).toBeNull();
    expect(chat.readRequest({ ...ok, catalogue: { sessions: ["push", "bad id!"] } }).catalogue.sessions).toEqual(["push"]);
  });
});
