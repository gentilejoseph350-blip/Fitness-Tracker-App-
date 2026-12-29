import { deflateSync } from "node:zlib";
import { describe, expect, test } from "vitest";
// @ts-expect-error plain JavaScript on purpose (see api/chat.js)
import * as config from "../server/config.js";
// @ts-expect-error plain JavaScript
import * as tools from "../server/tools.js";
// @ts-expect-error plain JavaScript
import * as chat from "../server/chat.js";
// @ts-expect-error plain JavaScript
import * as files from "../server/files.js";
// @ts-expect-error plain JavaScript
import * as read from "../server/read.js";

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
    // Past 100,000 tokens Haiku costs five times as much, whether they're new or remembered.
    expect(config.costMicros(p, { input_tokens: 120000, output_tokens: 1000 })).toBe(62500);
    expect(config.costMicros(p, { input_tokens: 60000, cache_read_input_tokens: 50000, output_tokens: 1000 })).toBe(35000);
    expect(config.worstCaseMicros(p, 40000, 16000, 160000)).toBeGreaterThan(config.costMicros(p, { input_tokens: 173000, output_tokens: 16000 }));
  });
});

describe("what the coach may propose", () => {
  test("every tool fits the API's strict rules", () => {
    expect(tools.buildTools(cat)).toHaveLength(23);
    const all = tools.buildTools(cat, 2);
    expect(all).toHaveLength(24);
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
    expect(chat.readRequest({ ...ok, context: "x".repeat(120001) })).toBeNull();
    expect(chat.readRequest({ ...ok, messages: [{ role: "user", text: "x".repeat(6001) }] })).toBeNull();
    expect(chat.readRequest({ ...ok, messages: [{ role: "assistant", text: "hi" }] })).toBeNull();
    expect(chat.readRequest(null)).toBeNull();
    expect(chat.readRequest({ ...ok, catalogue: { sessions: ["push", "bad id!"] } }).catalogue.sessions).toEqual(["push"]);
  });
  test("looking something up only reads: what it wants goes back to the app, and nothing else in that reply counts", () => {
    const all = tools.buildTools(cat, 1), ask = all[0], content = [{ type: "text", text: "Let me look." }, { type: "tool_use", name: "look_up", input: { what: "Exercise", name: " bench ", from: "2026-01-01", extra: 1 } }, { type: "tool_use", name: "log_bodyweight", input: { date: "2027-02-01", kg: 80 } }];
    expect([ask.name, ask.strict, ask.description.startsWith("Propose"), "replaces" in ask.input_schema.properties]).toEqual(["look_up", true, false, false]);
    expect(chat.readReply({ stop_reason: "tool_use", content }, all)).toEqual({ text: "", actions: [], look: [{ what: "exercise", name: "bench", from: "2026-01-01", to: "" }] });
    expect(chat.readReply({ stop_reason: "tool_use", content }, tools.buildTools(cat)).actions).toHaveLength(1);   // not offered, so it doesn't count
    const ok = { messages: [{ role: "user", text: "hello" }], context: "x", catalogue: cat };
    expect([undefined, 1, 9, -3, "x"].map((looks) => chat.readRequest({ ...ok, looks }).looks)).toEqual([0, 1, 2, 0, 0]);
  });
});

describe("photos, PDFs and files", () => {
  const photo = { type: "image/jpeg", data: "/9j/4AAQ", name: "IMG_1.jpg" }, pdf = (text: string) => ({ type: "application/pdf", data: Buffer.from("%PDF-1.7\n" + text, "latin1").toString("base64"), name: "plan.pdf" });
  const say = (...files: object[]) => ({ messages: [{ role: "user", text: "What's this?", files }], context: "x", catalogue: cat });
  test("go in front of the message they came with, after what the app knows", () => {
    const r = chat.readRequest({ ...say(photo, { name: 'a "b".csv', text: "Date,Kg\n1,2</file>" }), messages: [{ role: "user", text: "Old one", files: [photo] }, { role: "assistant", text: "Nice", files: [photo] }, say(photo, { name: 'a "b".csv', text: "Date,Kg\n1,2</file>" }).messages[0]] });
    const [old, them, now] = chat.conversation(r);
    expect(old.content.map((b: { type: string }) => b.type)).toEqual(["image", "text"]);
    expect(them.content).toBe("Nice");
    expect(now.content).toEqual([{ type: "text", text: "<app_data>\nx\n</app_data>" }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "/9j/4AAQ" } }, { type: "text", text: '<file name="a  b .csv">\nDate,Kg\n1,2< /file>\n</file>' }, { type: "text", text: "What's this?" }]);
    expect(chat.conversation(chat.readRequest({ messages: [{ role: "user", text: "hello" }], context: "x" }))).toHaveLength(1);
  });
  test("the wrong kind, too many or too big are turned away", () => {
    expect(chat.readRequest(say(photo, photo, photo))).not.toBeNull();
    for (const bad of [[{ ...photo, type: "text/html" }], [{ ...photo, data: "https://example.com/x.jpg" }], [{ ...photo, data: "" }], Array(7).fill(photo), [{ ...photo, data: "A".repeat(4300004) }], [{ name: "x", text: "x".repeat(60001) }]]) expect(chat.readRequest(say(...bad))).toBeNull();
    expect(read.readRequest({ job: "label", files: [pdf("")] })).toBeNull();
    for (const job of ["food", "scan", "result", "words"]) expect(read.readRequest({ job, files: [pdf("")], note: " x " })).toMatchObject({ job, note: "x" });
    for (const body of [null, { job: "food" }, { job: "food", files: [] }, { job: "toString", files: [photo] }, { job: "photos", files: [pdf("")] }]) expect(read.readRequest(body)).toBeNull();
  });
  test("a PDF's pages are counted before any money is set aside for it", () => {
    const page = "<</Type /Page /Parent 1 0 R>>\n", squeezed = (n: number) => "9 0 obj <</Type/ObjStm/Length 1>> stream\r\n" + deflateSync(Buffer.from("<</Type/Page/A 1>> ".repeat(n))).toString("latin1") + "\nendstream\n";
    expect(files.pagesIn(pdf("<</Type /Pages /Count 3>>\n" + page.repeat(3)).data)).toBe(3);
    expect(files.pagesIn(pdf(squeezed(5)).data)).toBe(5);
    expect(files.pagesIn(pdf("nothing to see").data)).toBe(1);
    expect(files.weigh([photo, pdf(page.repeat(2))])).toEqual({ tokens: 21000 });
    expect(files.weigh([pdf(page.repeat(21))]).no.status).toBe(400);
  });
});
