import { describe, expect, test } from "vitest";
// @ts-expect-error plain JavaScript on purpose (see api/chat.js)
import * as config from "../server/config.js";
// @ts-expect-error plain JavaScript
import * as tools from "../server/tools.js";
// @ts-expect-error plain JavaScript
import * as chat from "../server/chat.js";

const cat = { sessions: ["push"], targets: ["push/bench"], phases: ["one"], home: ["targets", "weight"] };
type Schema = { type?: unknown; enum?: string[]; properties?: Record<string, Schema>; items?: Schema; required?: string[]; additionalProperties?: boolean; anyOf?: unknown };
const walk = (s: Schema, f: (s: Schema) => void) => { f(s); Object.values(s.properties || {}).forEach((x) => walk(x, f)); if (s.items) walk(s.items, f); };

describe("settings and cost", () => {
  test("defaults to the cheapest model and a $0.25 day; a typo can't remove the limit", () => {
    expect(config.readConfig({})).toMatchObject({ model: "claude-haiku-5-5", limitUsd: 0.25, apiKey: "" });
    expect(config.readConfig({ CHAT_DAILY_LIMIT_USD: "lots" }).limitUsd).toBe(0.25);
    expect(config.readConfig({ CHAT_DAILY_LIMIT_USD: "0" }).limitUsd).toBe(0);
    expect(config.readConfig({ CHAT_MODEL: "something-new" }).price[1]).toBeGreaterThan(20);
  });
  test("a dearer model gets a shorter reply, so one can't use up the day", () => {
    const worst = (env: object) => { const c = config.readConfig(env); return config.worstCaseMicros(c.price, 90000, c.maxOutput) / 1e6; };
    expect(config.readConfig({}).maxOutput).toBe(16000);
    expect(worst({})).toBeLessThan(0.02);
    expect(worst({ CHAT_MODEL: "claude-sonnet-5-6" })).toBeLessThan(0.25);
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
    expect(all).toHaveLength(23);
    expect(all.filter((t: { strict?: boolean }) => t.strict).length).toBeLessThanOrEqual(20);
    for (const t of all) walk(t.input_schema, (s) => {
      expect(Array.isArray(s.type) || !!s.anyOf).toBe(false);   // these count towards a small limit
      if (s.enum) expect(s.enum.length).toBeGreaterThan(0);
      if (s.type === "object") { expect(s.additionalProperties).toBe(false); expect(s.required).toEqual(Object.keys(s.properties!)); }
    });
  });
  test("with no plan, only the things that don't need one", () => {
    const names = tools.buildTools({ sessions: [], targets: [], phases: [], home: [] }).map((t: { name: string }) => t.name);
    expect(names).toEqual(["log_workout", "log_food", "log_bodyweight", "log_result", "build_plan", "arrange_home", "remember"]);
  });
  test("what Claude sends is made to fit the shape, and stand-ins become nothing", () => {
    const shape = (name: string) => tools.buildTools(cat).find((t: { name: string }) => t.name === name).input_schema;
    expect(tools.tidy(shape("log_bodyweight"), { date: " 2027-02-01 ", kg: "80,5", extra: 1 })).toEqual({ date: "2027-02-01", kg: 80.5, replaces: "" });
    const w = tools.tidy(shape("log_workout"), { session: "PUSH", date: "2027-02-01", minutes: 0, effort: "Not_Said", finished: "true", exercises: JSON.stringify([{ name: "Bench press", sets: [{ weight_kg: 80, reps: 8, seconds: 0, effort: "GRIND" }] }]) });
    expect(w).toMatchObject({ session: "push", minutes: null, effort: null, finished: true, kind: "", exercises: [{ name: "Bench press", sets: [{ weight_kg: 80, reps: 8, seconds: null, effort: "grind" }] }] });
    expect(tools.tidy(shape("set_targets"), { phase: "one", kcal: 2200, protein: 0 })).toMatchObject({ kcal: 2200, protein: null, steps: null });
    expect(tools.tidy(shape("log_food"), null)).toMatchObject({ items: [] });
  });
  test("proposals only count if the reply finished properly", () => {
    const all = tools.buildTools(cat), content = [{ type: "thinking", thinking: "" }, { type: "text", text: "Here" }, { type: "tool_use", name: "log_bodyweight", input: { date: "2027-02-01", kg: 80 } }];
    expect(chat.readReply({ stop_reason: "tool_use", content }, all).actions[0]).toMatchObject({ type: "log_bodyweight", kg: 80, status: "proposed" });
    for (const stop_reason of ["max_tokens", "schema_enforcement_failed", "refusal"]) expect(chat.readReply({ stop_reason, content }, all).actions).toEqual([]);
    expect(chat.readReply({ stop_reason: "tool_use", content: [{ type: "tool_use", name: "delete_everything", input: {} }] }, all).actions).toEqual([]);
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
