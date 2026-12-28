/* The login check every request to our own server goes through: what it sends to Supabase,
   what it tells you when Supabase says no, and what it writes in Vercel's log. */
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { startFakeCoach } from "./e2e/fake-coach.mjs";
// @ts-expect-error the server is plain JavaScript on purpose
import { checkLogin } from "../server/login.js";

const TOKEN = "eyJlogin.token.secret", KEY = "sb_publishable_x";
let state: Record<string, unknown>, url: string, stop: () => void;
beforeAll(async () => {
  const f = await startFakeCoach(0, { id: "me", email: "a@b.c" });
  state = f.state; url = "http://127.0.0.1:" + (f.server.address() as { port: number }).port; stop = () => f.server.close();
});
afterAll(() => stop());
afterEach(() => { state.loginSays = null; vi.restoreAllMocks(); });

const check = async (supabaseUrl = url) => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const who = await checkLogin(new Request("http://x/api/chat", { headers: { authorization: "Bearer " + TOKEN } }), { supabaseUrl, supabaseKey: KEY });
  const logged = log.mock.calls.flat().map(String).join(" ");
  for (const secret of [TOKEN, KEY, "a@b.c"]) expect(logged).not.toContain(secret);
  return { who, logged, no: who.no && { status: who.no.status, ...(await who.no.json()) } };
};

describe("checking your login", () => {
  test("the login is sent once, the way Supabase insists on, so a good one gets in", async () => {
    const { who, logged } = await check();
    expect(who.no).toBeUndefined(); expect(who.spent).toBe(0); expect(logged).toBe("");
  });
  test.each([
    ["an expired login", 403, "bad_jwt", 401, "sign_in", /login has ended.*bad_jwt/],
    ["a login that was signed out", 403, "session_not_found", 401, "sign_in", /login has ended/],
    ["a request Supabase didn't like", 401, "no_authorization", 502, "login_check", /isn't your password or your login.*401 no_authorization/],
    ["too many at once", 429, "over_request_rate_limit", 503, "busy", /Too many/],
    ["Supabase being down", 500, "unexpected_failure", 502, "database", /Couldn't reach Supabase/],
  ])("%s gets its own message, and the real status and code are logged", async (_, status, code, ours, name, says) => {
    state.loginSays = [status, { code: status, error_code: code, msg: "about " + TOKEN }];
    const { no, logged } = await check();
    expect(no).toMatchObject({ status: ours, code: name }); expect(no!.message).toMatch(says);
    expect(logged).toContain("status=" + status);
    expect(logged).toContain("code=" + code);
  });
  test("no answer at all from Supabase", async () => {
    const { no, logged } = await check("http://127.0.0.1:1");
    expect(no).toMatchObject({ status: 502, code: "database" }); expect(no!.message).toMatch(/no answer/); expect(logged).toContain("status=none");
  });
  test("a wrong Supabase key in Vercel says so, rather than blaming your login", async () => {
    state.loginSays = [401, { message: "Invalid API key", hint: "Double check your key" }];
    const { no, logged } = await check();
    expect(no).toMatchObject({ status: 502, code: "bad_key" }); expect(no!.message).toMatch(/VITE_SUPABASE_PUBLISHABLE_KEY/); expect(logged).toContain("status=401");
  });
});
