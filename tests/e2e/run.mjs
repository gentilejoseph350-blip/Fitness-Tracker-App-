/* End-to-end check of what the app promises, in a real (headless) Chromium browser.
   Run:  npm run e2e   (needs Playwright + Chromium installed on the machine).

   It builds the app pointed at a FAKE Supabase and a FAKE Claude, with a made-up plan and
   made-up data. The chat's own server code (server/chat.js) runs for real.

   The parts don't depend on each other (each has its own database), so they run side by
   side. SHOTS=<folder> also saves a picture of each screen. */
import { createRequire } from "node:module";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createFakeSupabase, FAKE_URL } from "./fake-supabase.mjs";
import { startFakeCoach } from "./fake-coach.mjs";
import { serve } from "./serve.mjs";
import { planFile } from "../fixtures/example-plan.mjs";
import { handle } from "../../server/chat.js";

// Playwright is installed machine-wide, not as a project dependency (keeps Vercel builds lean).
const { chromium } = createRequire(import.meta.url)("playwright");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "dist-e2e");
const OUT_REDEPLOY = OUT + "-redeploy";
const PORT = 4789, COACH_PORT = 4790, REDEPLOY_PORT = 4791;
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.SHOTS;

function build(version, dir = OUT) {
  return promisify(exec)(`npx vite build --outDir ${dir} --emptyOutDir`, {
    cwd: ROOT,
    env: { ...process.env, VITE_SUPABASE_URL: FAKE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only", VERCEL_GIT_COMMIT_SHA: version },
  });
}

let passed = 0;
async function step(name, fn) {
  try { await fn(); } catch (e) { e.message = "[" + name + "] " + e.message; throw e; }
  passed++;
  console.log("ok  " + name);
}

// ---- dates and starting data ----
const london = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const add = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const TODAY = london();
const monday = add(TODAY, -((new Date(TODAY + "T12:00:00Z").getUTCDay() + 6) % 7));
const PLAN_START = add(monday, -7);
const YESTERDAY = add(TODAY, -1);

// A session from the old 40-week programme, logged before FAT2FIT existed.
const USER = createFakeSupabase().USER;
const OLD_ID = "99999999-0000-4000-8000-000000000001";
const oldData = () => ({
  workouts: [{ id: OLD_ID, user_id: USER.id, plan_version: "legacy-40wk", plan_session_key: "w1-A", performed_on: "2026-01-05", completed: true, completed_at: "2026-01-05T10:00:00Z", notes: "old and gold", conditioning_format: null, created_at: "2026-01-05T09:00:00Z" }],
  sets: [0, 1].map((i) => ({ id: "99999999-0000-4000-8000-00000000001" + i, user_id: USER.id, workout_id: OLD_ID, kind: "main", exercise: "Back Squat", segment_index: 0, set_index: i, weight_kg: 97.5, reps: 5 - i, done: true, created_at: "2026-01-05T09:00:00Z" })),
});

const coach = await startFakeCoach(COACH_PORT, USER);
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${COACH_PORT}`;
const serverEnv = { VITE_SUPABASE_URL: `http://127.0.0.1:${COACH_PORT}`, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only" };
const SECRET = "sk-ant-test-key-never-in-browser";

await build("aaaaaaa1111111");
fs.cpSync(OUT, OUT_REDEPLOY, { recursive: true });
const server = await serve(OUT, PORT, (r) => handle(r, serverEnv));
const browser = await chromium.launch();
const pageErrors = [];

async function newPhone(fake) {
  // Service workers off here so the fake database sees every request; the SW gets its own test below.
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true, timezoneId: "Europe/London", locale: "en-GB", hasTouch: true });
  await ctx.route(FAKE_URL + "/**", fake.handler);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => pageErrors.push(e));
  return { ctx, page };
}
const statusIs = (page, re, timeout = 8000) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-testid="save-status"]')?.textContent || ""), re, { timeout });
const expectSaved = (page) => statusIs(page, "Saved");
async function login(page, password = "correct-horse") {
  await page.goto(BASE + "/");
  await page.fill("#email", "joe@example.com");
  await page.fill("#password", password);
  await page.click("button[type=submit]");
}
const shot = async (page, name, fullPage = true) => { if (SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: path.join(SHOTS, name + ".png"), fullPage }); } };
const pickFile = async (page, testId, name, text) => page.getByTestId(testId).setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
const noSidewaysScroll = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "page scrolls sideways");
const open = async (page, key, date) => { await page.goto(BASE + "/#/session/" + encodeURIComponent(key + "@" + date)); };

/** Its own database (with the old session in it), and a phone. `ready` = signed in, plan loaded. */
async function world(ready = true) {
  const fake = createFakeSupabase(), db = fake.state.db, old = oldData();
  db.workouts.push(...structuredClone(old.workouts)); db.sets.push(...structuredClone(old.sets));
  if (ready) {
    const { plan } = JSON.parse(planFile(PLAN_START));
    db.plans.push({ id: plan.id, user_id: USER.id, name: plan.name, starts_on: plan.startsOn, ends_on: plan.endsOn, doc: plan, activated_at: PLAN_START + "T08:00:00Z", created_at: PLAN_START + "T08:00:00Z" });
  }
  const { ctx: phone, page } = await newPhone(fake);
  if (ready) { await login(page); await page.getByTestId("pick").waitFor(); }
  return {
    fake, db, old, phone, page,
    session: (key, date) => db.workouts.find((w) => w.plan_session_key === key + "@" + date),
    setsIn: (w, exercise) => db.sets.filter((x) => x.workout_id === w.id && x.exercise === exercise).sort((a, b) => a.set_index - b.set_index),
    assertOldDataUntouched() {
      assert.deepEqual(db.workouts.find((w) => w.id === OLD_ID), old.workouts[0]);
      assert.deepEqual(db.sets.filter((x) => x.workout_id === OLD_ID), old.sets);
    },
  };
}

async function training() {
  const { fake, db, page, session, setsIn, assertOldDataUntouched } = await world(false);

  await step("wrong password is rejected", async () => {
    await login(page, "nope");
    await page.getByText("Wrong email or password.").waitFor();
    await shot(page, "00-login");
  });

  await step("BEFORE the database update: old data shows, weight saves, export works", async () => {
    fake.state.oldDatabase = true;
    await page.fill("#password", "correct-horse");
    await page.click("button[type=submit]");
    await page.getByTestId("update-needed").waitFor();
    await shot(page, "01-update-needed");
    await page.getByTestId("bodyweight-input").fill("82.4");
    await page.getByTestId("bodyweight-log").click();
    await expectSaved(page);
    assert.equal(Number(db.bodyweight[0].weight_kg), 82.4);
    await page.getByText(/last: 82.4 kg/).waitFor();
    assert.equal(await page.getByTestId("bodyweight-input").inputValue(), "");
    await page.goto(BASE + "/#/history");
    await page.getByTestId("old-plan").locator("summary").click();
    await page.getByText("old and gold").waitFor();
    await page.goto(BASE + "/#/settings");
    await page.getByTestId("export").click();
    await page.getByTestId("export-ready").waitFor();
    await page.goto(BASE + "/#/coach");
    await page.getByTestId("coach-off").waitFor();
  });

  await step("after the update: 'Check again' moves on, and the plan file loads", async () => {
    fake.state.oldDatabase = false;
    await page.goto(BASE + "/#/today");
    await page.getByRole("button", { name: "Check again" }).click();
    await page.getByText("Load your training plan").waitFor();
    await pickFile(page, "plan-file", "x.json", "{}");
    await page.getByText("That isn't a FAT2FIT plan file.").waitFor();
    assert.equal(db.plans.length, 0);
    await pickFile(page, "plan-file", "plan.json", planFile(PLAN_START));
    await page.getByTestId("plan-load").click();
    await expectSaved(page);
    assert.equal(db.plans.length, 1);
    await page.getByTestId("start").waitFor();
    await page.getByText("of 10 sessions").waitFor();
    await noSidewaysScroll(page);
  });

  await step("log a session from yesterday: tick fills the blanks, and it's all saved as rows", async () => {
    await page.getByTestId("pick").click();
    await page.getByTestId("pick-date").fill(YESTERDAY);
    await shot(page, "03-pick", false);
    await page.getByTestId("pick-push").click();
    await page.getByTestId("tick-bench-0").click(); // no weight yet: refuse, don't guess
    await page.getByText("Add the weight first.").waitFor();
    assert.equal(db.workouts.length, 1, "nothing saved yet");
    await page.getByTestId("weight-bench-0").fill("60");
    for (const i of [0, 1, 2]) { await page.getByTestId("amount-bench-" + i).fill("8"); await page.getByTestId("tick-bench-" + i).click(); }
    await page.getByTestId("ex-bench").getByRole("button", { name: "A grind" }).click();
    await page.getByTestId("tick-dips-0").click(); // bodyweight only
    await page.getByTestId("weight-raise-0").fill("8");
    await page.getByTestId("amount-raise-0").fill("12"); // typed but never ticked
    await page.getByTestId("notes").fill("felt strong");
    await page.getByTestId("minutes").fill("48");
    await page.getByTestId("toggle-done").click();
    await page.waitForURL(/#\/today/);
    await expectSaved(page);
    const w = session("push", YESTERDAY);
    assert.equal(w.completed, true); assert.equal(w.minutes, 48); assert.equal(w.notes, "felt strong");
    assert.equal(w.plan_snapshot.items.length, 3);
    assert.deepEqual(setsIn(w, "Bench press").map((s) => [Number(s.weight_kg), s.reps, s.done, s.effort]), [[60, 8, true, null], [60, 8, true, null], [60, 8, true, "grind"]]);
    assert.equal(setsIn(w, "Dips")[0].weight_kg, null);
    assert.equal(setsIn(w, "Lateral raise")[0].done, true);
  });

  await step("today: last time's numbers are shown, and the weight goes up when it should", async () => {
    await open(page, "push", TODAY);
    await page.getByText("Every set hit 8 last time, so go up 2.5 kg.").waitFor();
    await page.getByText("Last time 60 kg × 8, 8, 8").waitFor();
    assert.equal(await page.getByTestId("weight-bench-0").getAttribute("placeholder"), "62.5");
    await page.getByTestId("tick-bench-0").click();
    await expectSaved(page);
    assert.equal(Number(setsIn(session("push", TODAY), "Bench press")[0].weight_kg), 62.5);
    await noSidewaysScroll(page);
    await shot(page, "04-session");
  });

  await step("swap from today: today's session changes, yesterday's doesn't", async () => {
    await open(page, "legs-a", TODAY);
    const past = structuredClone(session("push", YESTERDAY));
    await page.getByTestId("swap-squat").click();
    await page.getByRole("button", { name: /^Leg press/ }).click();
    await page.getByText(/Legs A: Back squat → Leg press, 3 × 8–12\. From .* onwards\. Past sessions stay as they are\./).waitFor();
    await shot(page, "05-swap", false);
    await page.getByTestId("swap-confirm").click();
    await page.getByRole("heading", { name: "Leg press" }).waitFor();
    await expectSaved(page);
    assert.equal(db.plan_changes.length, 1);
    assert.equal(db.plan_changes[0].effective_from, TODAY);
    assert.equal(db.plan_changes[0].effective_to, null);
    assert.equal(db.plans[0].doc.sessions[0].items[0].name, "Back squat", "the original plan is never edited");
    await open(page, "legs-a", YESTERDAY);
    await page.getByRole("heading", { name: "Back squat" }).waitFor();
    assert.equal(await page.getByTestId("swap-squat").count(), 0, "past days can't be changed");
    // A swap in a session with sets already logged keeps what was logged.
    await open(page, "push", TODAY);
    await page.getByTestId("swap-bench").click();
    await page.getByTestId("swap-name").fill("Floor press");
    await page.getByTestId("swap-confirm").click();
    await page.getByRole("heading", { name: "Floor press" }).waitFor();
    await page.getByRole("heading", { name: "Bench press" }).waitFor();
    await expectSaved(page);
    assert.deepEqual(session("push", TODAY).plan_snapshot.items.map((i) => i.name), ["Bench press", "Floor press", "Dips", "Lateral raise"]);
    assert.deepEqual(session("push", YESTERDAY), past, "yesterday's row is byte-for-byte the same");
  });

  await step("undo puts the plan back", async () => {
    await page.goto(BASE + "/#/plan");
    await shot(page, "06-plan");
    await noSidewaysScroll(page);
    await page.getByTestId("plan-changes").getByRole("button", { name: "Undo" }).first().click(); // the bench swap
    await expectSaved(page);
    assert.equal(db.plan_changes.filter((c) => c.undone_at).length, 1);
    assert.deepEqual(session("push", TODAY).plan_snapshot.items.map((i) => i.name), ["Bench press", "Dips", "Lateral raise"]);
    await page.goto(BASE + "/#/plan/push");
    await page.getByTestId("swap-bench").getByText("Bench press").waitFor();
    await shot(page, "07-plan-session");
  });

  await step("a swim: one tap per drill, minutes filled in on finish", async () => {
    await open(page, "swim", TODAY);
    await page.getByTestId("drill-float").click();
    await shot(page, "08-swim");
    await page.getByTestId("toggle-done").click();
    await page.waitForURL(/#\/today/);
    await expectSaved(page);
    assert.equal(session("swim", TODAY).minutes, 30);
    assert.equal(setsIn(session("swim", TODAY), "Front float")[0].done, true);
    await page.getByText("Swim done").waitFor();
    await shot(page, "02-today");
  });

  await step("reload (= swipe away and reopen): data comes back from the database", async () => {
    await page.reload();
    await page.getByText("Swim done").waitFor();
    await page.goto(BASE + "/#/history");
    await page.getByText("felt strong").waitFor();
    await page.getByText("Bench press: 60 kg × 8, 8, 8").waitFor();
    await page.getByTestId("old-plan").locator("summary").click();
    await page.getByText("Back Squat: 97.5 kg × 5, 4").waitFor();
    await shot(page, "09-history");
    await page.goto(BASE + "/#/progress");
    await page.getByTestId("weight-chart").locator("svg").waitFor();
    await shot(page, "10-progress");
    await noSidewaysScroll(page);
    assertOldDataUntouched();
  });

  await step("nothing but the login session is stored in the browser", async () => {
    const keys = await page.evaluate(() => Object.keys(localStorage));
    assert.ok(keys.length >= 1 && keys.every((k) => /^sb-.*-auth-token/.test(k)), "localStorage keys: " + JSON.stringify(keys));
    assert.equal((await page.evaluate(() => Object.keys(sessionStorage))).length, 0);
    assert.deepEqual(await page.evaluate(async () => (indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : [])), []);
  });

}

async function failures() {
  const { fake, db, phone, page } = await world();

  await step("airplane mode: save shows FAILED, typed value stays, Retry works", async () => {
    await open(page, "legs-a", TODAY);
    await phone.setOffline(true); fake.state.offline = true;
    const n = db.sets.length;
    await page.getByTestId("weight-squat-0").fill("100");
    await statusIs(page, "Failed", 20000);
    await page.locator(".fb-title").waitFor();
    assert.equal(await page.getByTestId("weight-squat-0").inputValue(), "100", "typed value kept on screen");
    assert.match(await page.getByTestId("weight-squat-0").getAttribute("class"), /fail/);
    assert.equal(db.sets.length, n, "nothing reached the database");
    await shot(page, "11-failed", false);
    await phone.setOffline(false); fake.state.offline = false;
    await page.getByTestId("retry").click();
    await expectSaved(page);
    assert.equal(await page.locator(".fb-title").count(), 0);
    assert.ok(db.sets.some((s) => Number(s.weight_kg) === 100), "retried value is in the database");
  });

  await step("a server error also shows FAILED (and Retry fixes it)", async () => {
    fake.state.failWrites = true;
    await page.getByTestId("amount-squat-0").fill("7");
    await statusIs(page, "Failed");
    await page.getByText("Service unavailable (test)").waitFor();
    fake.state.failWrites = false;
    await page.getByTestId("retry").click();
    await expectSaved(page);
  });

  await step("a bad value (5.5 reps) fails visibly instead of being changed", async () => {
    await page.getByTestId("amount-squat-1").fill("5.5");
    await page.getByText(/isn't a whole number of reps/).waitFor({ timeout: 8000 });
    assert.equal(await page.getByTestId("amount-squat-1").inputValue(), "5.5");
    await page.getByTestId("amount-squat-1").fill("5");
    await expectSaved(page);
  });

  await step("a request that never answers fails after the timeout (not 'saving…' forever)", async () => {
    fake.state.hangWrites = true;
    await page.getByTestId("amount-squat-2").fill("6");
    await statusIs(page, "Failed", 25000);
    await page.getByText(/timed out/).waitFor();
    fake.state.hangWrites = false;
    await page.getByTestId("retry").click();
    await expectSaved(page);
  });

}

async function theCoach() {
  const { db, page, session, setsIn } = await world();
  await open(page, "push", TODAY);
  await page.getByTestId("weight-bench-0").fill("62.5");
  await page.getByTestId("tick-bench-0").click();
  await expectSaved(page);

  await step("coach without an API key: says it isn't set up", async () => {
    await page.goto(BASE + "/#/coach");
    await page.getByTestId("coach-off").getByText("The coach isn't set up yet").waitFor();
    await shot(page, "12-coach-off");
    assert.equal(coach.state.requests.length, 0);
  });

  await step("coach with a key: proposes a log, and nothing is saved until confirmed", async () => {
    serverEnv.ANTHROPIC_API_KEY = SECRET;
    coach.state.reply = [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: "Good work. Here's that on a card." }, { type: "tool_use", id: "t1", name: "log_workout", input: {
      session: "push", date: TODAY, minutes: null, effort: "not_said", notes: "", finished: false,
      exercises: [{ name: "Bench press", sets: [80, 80, 80].map((weight_kg, i) => ({ weight_kg, reps: 8, seconds: null, effort: i === 2 ? "grind" : "not_said" })) }],
    } }];
    await page.getByRole("button", { name: "Check again" }).click();
    await page.getByTestId("coach-input").fill("Bench 80 for 3 sets of 8, last set was a grind");
    await page.getByTestId("coach-send").click();
    await page.getByTestId("proposal").getByText("Bench press: 80 kg × 8, 8, 8 (set 3 a grind)").waitFor();
    await expectSaved(page);
    await shot(page, "13-coach");
    const w = session("push", TODAY);
    assert.equal(setsIn(w, "Bench press").length, 1, "nothing logged before the tap");
    assert.equal(db.chat_messages.length, 2);
    await page.getByTestId("confirm").click();
    await page.getByTestId("proposal").getByText("Logged").waitFor();
    await expectSaved(page);
    assert.deepEqual(setsIn(w, "Bench press").map((s) => [Number(s.weight_kg), s.effort]), [[62.5, null], [80, null], [80, null], [80, "grind"]], "earlier set kept, new ones added after it");
  });

  await step("coach proposes a plan change: only happens on confirm, and can be undone", async () => {
    coach.state.reply = [{ type: "text", text: "A leg press takes your back out of it." }, { type: "tool_use", id: "t2", name: "swap_exercise", input: {
      target: "push/dips", exercise: { name: "Close-grip bench", sets: 3, min: 8, max: 10, unit: "reps", load: "kg", per_side: false }, from: TODAY, only_that_day: false, why: "It's easier on your shoulders." } }];
    const n = db.plan_changes.length;
    await page.getByTestId("coach-input").fill("Dips hurt my shoulder, swap them for close-grip bench");
    await page.getByTestId("coach-send").click();
    const card = page.getByTestId("proposal").last();
    await card.getByText("Push: Dips → Close-grip bench, 3 × 8–10").waitFor();
    assert.equal(db.plan_changes.length, n);
    await card.getByTestId("confirm").click();
    await expectSaved(page);
    assert.equal(db.plan_changes.length, n + 1);
    assert.equal(db.plan_changes.at(-1).source, "chat");
    assert.ok(db.chat_messages.at(-1).actions[0].status === "confirmed", "the card remembers it was confirmed");
  });

  await step("the key stays on the server, and the request to Claude is what we expect", async () => {
    const r = coach.state.requests[0];
    assert.equal(r.headers.authorization, "Bearer " + SECRET);
    assert.equal(r.body.model, "claude-haiku-5-5");
    assert.equal(JSON.stringify(r.body).includes(USER.email), false, "email isn't sent to Claude");
    assert.match(JSON.stringify(r.body.messages.at(-1)), /Bench press \[push\/bench\]/);
    const files = fs.readdirSync(path.join(OUT, "assets")).map((f) => fs.readFileSync(path.join(OUT, "assets", f), "latin1")).join("");
    assert.equal(files.includes("ANTHROPIC_API_KEY=") || files.includes("sk-ant") || files.includes("api.anthropic.com"), false);
    assert.equal((await fetch(BASE + "/api/chat")).status, 401, "no login, no chat");
    assert.equal((await fetch(BASE + "/api/chat", { method: "POST", headers: { authorization: "Bearer nonsense" }, body: "{}" })).status, 401);
  });

  await step("daily limit reached, and Claude being down: clear message, 'Ask again' works", async () => {
    const calls = coach.state.requests.length;
    coach.state.spent = 249000;
    await page.getByTestId("coach-input").fill("How's my week?");
    await page.getByTestId("coach-send").click();
    await page.getByText(/today's chat limit reached/).waitFor();
    assert.equal(coach.state.requests.length, calls, "Claude isn't called once the limit is hit");
    coach.state.spent = 0; coach.state.httpError = 529;
    await page.getByRole("button", { name: "Ask again" }).click();
    await page.getByText(/Claude didn't answer/).waitFor();
    assert.equal(coach.state.spent, 0); assert.equal(coach.state.holds.size, 0);
    coach.state.httpError = null; coach.state.reply = [{ type: "text", text: "Going well." }];
    await page.getByRole("button", { name: "Ask again" }).click();
    await page.getByText("Going well.").waitFor();
    await expectSaved(page);
    assert.equal(db.chat_messages.filter((m) => m.content === "How's my week?").length, 1);
  });

}

async function backup() {
  const { fake, db, old, page } = await world();
  await open(page, "swim", TODAY);
  await page.getByTestId("drill-float").click();
  await page.getByTestId("toggle-done").click();
  await expectSaved(page);
  await page.goto(BASE + "/#/plan/push");
  await page.getByTestId("swap-dips").click();
  await page.getByTestId("swap-name").fill("Bench dips");
  await page.getByTestId("swap-confirm").click();
  await page.goto(BASE + "/#/today");
  await page.getByTestId("bodyweight-input").fill("82.4");
  await page.getByTestId("bodyweight-log").click();
  await page.getByText(/last: 82.4 kg/).waitFor();
  await expectSaved(page);
  db.chat_messages.push({ id: "77777777-0000-4000-8000-000000000001", user_id: USER.id, role: "user", content: "hello", actions: [], created_at: TODAY + "T08:00:00Z" });

  let exported;
  await step("export: the file contains everything, read from the database", async () => {
    await page.goto(BASE + "/#/settings");
    await shot(page, "14-settings");
    await page.getByTestId("export").click();
    await page.getByTestId("export-ready").waitFor();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-save").click()]);
    assert.match(dl.suggestedFilename(), /^fat2fit-export-/);
    exported = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    assert.equal(exported.format, 3);
    for (const t of ["workouts", "sets", "bodyweight", "plans", "plan_changes", "chat_messages"]) assert.equal(exported.tables[t].length, db[t].length, t);
  });

  await step("import: into an empty database everything comes back; twice makes no duplicates", async () => {
    const was = structuredClone(db);
    for (const t of Object.keys(db)) db[t].length = 0;
    page.on("dialog", (d) => d.accept());
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => { const t = document.getElementById("toast"); if (t) t.textContent = ""; });
      await pickFile(page, "import-file", "export.json", JSON.stringify(exported));
      await page.waitForFunction(() => /Import confirmed/.test(document.getElementById("toast")?.textContent || ""), null, { timeout: 10000 });
    }
    // Weigh-ins are matched by day rather than by id (one a day), so their id may differ.
    const strip = (rows) => rows.map(({ updated_at, ...r }) => (r.measured_on ? { ...r, id: r.measured_on } : r)).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const t of ["workouts", "bodyweight", "plans", "plan_changes", "chat_messages"]) {
      const a = strip(db[t]), b = strip(was[t]);
      assert.equal(a.length, b.length, t);
      a.forEach((r, i) => { for (const [k, v] of Object.entries(r)) if (v != null) assert.deepEqual(v, b[i][k], t + "." + k); });
    }
    assert.equal(db.sets.length, was.sets.length);
  });

  await step("a format 2 export (from before FAT2FIT) still imports", async () => {
    const file = { ...exported, format: 2, tables: { user_settings: [], workouts: old.workouts, sets: old.sets, bodyweight: exported.tables.bodyweight, one_rep_maxes: [] } };
    file.counts = Object.fromEntries(Object.entries(file.tables).map(([k, v]) => [k, v.length]));
    const n = { w: db.workouts.length, s: db.sets.length, p: db.plans.length };
    await page.evaluate(() => { document.getElementById("toast").textContent = ""; });
    await pickFile(page, "import-file", "old.json", JSON.stringify(file));
    await page.waitForFunction(() => /Import confirmed/.test(document.getElementById("toast")?.textContent || ""), null, { timeout: 10000 });
    assert.deepEqual({ w: db.workouts.length, s: db.sets.length, p: db.plans.length }, n);
  });

  await step("wrong files are refused with a clear message", async () => {
    await pickFile(page, "import-file", "a.json", JSON.stringify({ app: "fitness-tracker", data: { logs: { "w1-A": { done: true } } } }));
    await page.getByText(/backup from the OLD app/).waitFor();
    await pickFile(page, "import-file", "b.json", planFile(PLAN_START));
    await page.getByText(/plan file, not a data export/).waitFor();
  });

  await step("the laptop sees the same data; same session on both makes no duplicate", async () => {
    const { ctx: laptop, page: lp } = await newPhone(fake);
    await lp.setViewportSize({ width: 1280, height: 800 });
    await login(lp);
    await lp.getByText("Swim done").waitFor();
    await shot(lp, "15-laptop", false);
    await open(lp, "walk", TODAY);
    await lp.getByTestId("notes").fill("from laptop");
    await expectSaved(lp);
    await open(page, "walk", TODAY); // the phone loaded earlier and doesn't know about it
    await page.getByTestId("notes").fill("from phone");
    await expectSaved(page);
    const rows = db.workouts.filter((w) => w.plan_session_key === "walk@" + TODAY);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].notes, "from phone");
    await laptop.close();
  });

}

async function redeploy() {
  const fake = createFakeSupabase(), BASE = `http://127.0.0.1:${REDEPLOY_PORT}`;
  const server2 = await serve(OUT_REDEPLOY, REDEPLOY_PORT);
  await step("after a redeploy the installed app loads the new version by itself", async () => {
    const ctx = await browser.newContext(); // service worker ON
    await ctx.route(FAKE_URL + "/**", fake.handler);
    const p = await ctx.newPage();
    await p.goto(BASE + "/");
    await p.getByText("Version aaaaaaa").waitFor();
    await p.evaluate(async () => { await navigator.serviceWorker.ready; });
    await p.reload(); // now served by the service worker (like the installed app offline)
    await p.getByText("Version aaaaaaa").waitFor();
    await build("bbbbbbb2222222", OUT_REDEPLOY); // the "redeploy"
    await p.reload(); // reopen the app
    await p.getByText("Version bbbbbbb").waitFor({ timeout: 15000 });
    await ctx.close();
  });
  server2.close();
}

try {
  const results = await Promise.allSettled([training(), failures(), theCoach(), backup(), redeploy()]);
  const bad = results.filter((r) => r.status === "rejected");
  for (const r of bad) console.error("FAILED", r.reason);
  if (bad.length) throw new Error(bad.length + " part(s) failed");
  assert.deepEqual(pageErrors.map(String), [], "errors in the page");
  console.log(`\nALL ${passed} END-TO-END CHECKS PASSED`);
} catch (e) {
  console.error(e.message);
  let n = 0;
  if (SHOTS) for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: path.join(SHOTS, "failure-" + ++n + ".png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close(); coach.server.close();
  for (const d of [OUT, OUT_REDEPLOY]) fs.rmSync(d, { recursive: true, force: true });
}
