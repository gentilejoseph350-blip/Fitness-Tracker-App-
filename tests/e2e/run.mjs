/* End-to-end check of the Phase 1 promises, in a real (headless) Chromium browser.
   Run:  npm run e2e   (needs Playwright + Chromium installed on the machine).

   It builds the app pointed at a FAKE Supabase (tests/e2e/fake-supabase.mjs) and checks:
    1. login works; wrong password is rejected
    2. logging a bodyweight and a workout shows "saved" only after the database has the rows
    3. a full reload ("swipe the app away") shows the same data, loaded from the database
    4. nothing but the Supabase login session is stored in the browser
    5. offline: a save shows "failed", the typed value stays, Retry works once back online
    6. a bad value (5.5 reps) fails visibly instead of being changed or dropped
    7. a request that never answers fails after the timeout instead of "saving…" forever
    8. export contains the data; import of that file works without duplicating rows
    9. a second browser ("the laptop") sees the same data
   10. after a redeploy, the installed app switches to the new version by itself */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createFakeSupabase, FAKE_URL } from "./fake-supabase.mjs";
import { serve } from "./serve.mjs";

// Playwright is installed machine-wide, not as a project dependency (keeps Vercel builds lean).
const { chromium } = createRequire(import.meta.url)("playwright");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "dist-e2e");
const PORT = 4789;
const BASE = `http://127.0.0.1:${PORT}`;

function build(version) {
  execSync(`npx vite build --outDir ${OUT} --emptyOutDir`, {
    cwd: ROOT, stdio: "pipe",
    env: { ...process.env, VITE_SUPABASE_URL: FAKE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only", VERCEL_GIT_COMMIT_SHA: version },
  });
}

let passed = 0;
async function step(name, fn) {
  process.stdout.write("• " + name + " … ");
  await fn();
  passed++;
  console.log("ok");
}

const fake = createFakeSupabase();
const db = fake.state.db;
build("aaaaaaa1111111");
const server = await serve(OUT, PORT);
const browser = await chromium.launch();

async function newPhone() {
  // Service workers off here so the fake database sees every request; the SW gets its own test below.
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, acceptDownloads: true });
  await ctx.route(FAKE_URL + "/**", fake.handler);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { throw e; });
  return { ctx, page };
}
const status = (page) => page.getByTestId("save-status");
async function expectSaved(page) { await page.waitForFunction(() => /Saved/.test(document.querySelector('[data-testid="save-status"]')?.textContent || ""), null, { timeout: 8000 }); }
async function login(page, password = "correct-horse") {
  await page.goto(BASE + "/");
  await page.fill("#email", "joe@example.com");
  await page.fill("#password", password);
  await page.click("button[type=submit]");
}

try {
  const { ctx: phone, page } = await newPhone();

  await step("wrong password is rejected", async () => {
    await login(page, "nope");
    await page.getByText("Wrong email or password.").waitFor();
  });

  await step("login loads the app from the database", async () => {
    await page.fill("#password", "correct-horse");
    await page.click("button[type=submit]");
    await page.getByTestId("bodyweight-card").waitFor();
    assert.equal(await status(page).count(), 0, "no save indicator before anything is saved");
  });

  await step("bodyweight: 'saved' only once the database has the row", async () => {
    await page.getByTestId("bodyweight-input").fill("82.4");
    await page.getByTestId("bodyweight-log").click();
    await expectSaved(page);
    assert.equal(db.bodyweight.length, 1);
    assert.equal(Number(db.bodyweight[0].weight_kg), 82.4);
    await page.waitForFunction(() => document.querySelector('[data-testid="bodyweight-input"]').value === "");
    await page.getByText("last: 82.4 kg").waitFor();
  });

  await step("workout: sets, notes and completion are saved as rows", async () => {
    await page.goto(BASE + "/#/session/w1-A");
    await page.getByTestId("seg-weight-0").fill("97.5");
    await page.getByTestId("reps-0").fill("5");
    await page.getByTestId("reps-1").fill("4");
    await page.getByTestId("notes").fill("felt strong");
    await expectSaved(page);
    assert.equal(db.workouts.length, 1);
    assert.equal(db.workouts[0].plan_session_key, "w1-A");
    assert.equal(db.workouts[0].notes, "felt strong");
    const main = db.sets.filter((s) => s.kind === "main");
    assert.equal(main.length, 5, "5×5 squat → 5 set rows");
    assert.ok(main.every((s) => Number(s.weight_kg) === 97.5));
    assert.equal(main.find((s) => s.set_index === 0).reps, 5);
    assert.equal(main.find((s) => s.set_index === 1).reps, 4);
    await page.getByTestId("toggle-done").click();
    await page.waitForURL(/#\/week/);
    await expectSaved(page);
    assert.equal(db.workouts[0].completed, true);
  });

  await step("reload (= swipe away and reopen): data comes back from the database", async () => {
    await page.reload();
    await page.getByText("logged 97.5kg × 5,4").waitFor();
    await page.goto(BASE + "/#/session/w1-A");
    assert.equal(await page.getByTestId("notes").inputValue(), "felt strong");
    assert.equal(await page.getByTestId("reps-1").inputValue(), "4");
  });

  await step("nothing but the login session is stored in the browser", async () => {
    const keys = await page.evaluate(() => Object.keys(localStorage));
    assert.ok(keys.length >= 1 && keys.every((k) => /^sb-.*-auth-token/.test(k)), "localStorage keys: " + JSON.stringify(keys));
    assert.equal((await page.evaluate(() => Object.keys(sessionStorage))).length, 0);
    const idb = await page.evaluate(async () => (indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : []));
    assert.deepEqual(idb, [], "IndexedDB databases: " + JSON.stringify(idb));
  });

  await step("airplane mode: save shows FAILED, typed value stays, Retry works", async () => {
    await page.goto(BASE + "/#/session/w1-B");
    await phone.setOffline(true); fake.state.offline = true;
    const before = db.sets.length;
    await page.getByTestId("reps-0").fill("8");
    await page.waitForFunction(() => /Failed/.test(document.querySelector('[data-testid="save-status"]')?.textContent || ""), null, { timeout: 20000 });
    await page.locator(".fb-title").waitFor();
    assert.equal(await page.getByTestId("reps-0").inputValue(), "8", "typed value kept on screen");
    assert.match(await page.getByTestId("reps-0").getAttribute("class"), /fail/);
    assert.equal(db.sets.length, before, "nothing reached the database");
    await phone.setOffline(false); fake.state.offline = false;
    await page.getByTestId("retry").click();
    await expectSaved(page);
    assert.equal(await page.locator(".fb-title").count(), 0);
    assert.ok(db.sets.some((s) => s.reps === 8), "retried value is in the database");
  });

  await step("a server error also shows FAILED (and Retry fixes it)", async () => {
    fake.state.failWrites = true;
    await page.getByTestId("reps-1").fill("7");
    await page.waitForFunction(() => /Failed/.test(document.querySelector('[data-testid="save-status"]')?.textContent || ""), null, { timeout: 8000 });
    await page.getByText("Service unavailable (test)").waitFor();
    fake.state.failWrites = false;
    await page.getByTestId("retry").click();
    await expectSaved(page);
  });

  await step("a bad value (5.5 reps) fails visibly instead of being changed", async () => {
    await page.getByTestId("reps-2").fill("5.5");
    await page.getByText(/isn't a whole number of reps/).waitFor({ timeout: 8000 });
    assert.equal(await page.getByTestId("reps-2").inputValue(), "5.5");
    await page.getByTestId("reps-2").fill("5");
    await expectSaved(page);
  });

  await step("a request that never answers fails after the timeout (not 'saving…' forever)", async () => {
    fake.state.hangWrites = true;
    await page.getByTestId("reps-3").fill("6");
    await page.waitForFunction(() => /Failed/.test(document.querySelector('[data-testid="save-status"]')?.textContent || ""), null, { timeout: 25000 });
    await page.getByText(/timed out/).waitFor();
    fake.state.hangWrites = false;
    await page.getByTestId("retry").click();
    await expectSaved(page);
  });

  let exported;
  await step("export: the file contains the data, read from the database", async () => {
    await page.goto(BASE + "/#/settings");
    await page.getByTestId("export").click();
    await page.getByTestId("export-ready").waitFor();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-save").click()]);
    exported = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    assert.equal(exported.format, 2);
    assert.equal(exported.tables.bodyweight[0].weight_kg, 82.4);
    assert.equal(exported.tables.workouts.length, db.workouts.length);
    assert.equal(exported.tables.sets.length, db.sets.length);
    assert.ok(exported.tables.workouts.some((w) => w.notes === "felt strong"));
  });

  await step("import: restoring an export overwrites matching rows, no duplicates", async () => {
    const counts = { w: db.workouts.length, s: db.sets.length, b: db.bodyweight.length };
    exported.tables.bodyweight[0].weight_kg = 83.1;
    const file = path.join(OUT, "import-test.json");
    fs.writeFileSync(file, JSON.stringify(exported));
    page.once("dialog", (d) => d.accept());
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Import from file").click()]);
    await chooser.setFiles(file);
    await page.waitForFunction(() => /Import confirmed/.test(document.getElementById("toast")?.textContent || ""), null, { timeout: 10000 });
    assert.equal(db.workouts.length, counts.w);
    assert.equal(db.sets.length, counts.s);
    assert.equal(db.bodyweight.length, counts.b);
    assert.equal(db.bodyweight[0].weight_kg, 83.1);
    fs.unlinkSync(file);
  });

  await step("old-app backup files are refused with a clear message", async () => {
    const file = path.join(OUT, "old-backup-test.json");
    fs.writeFileSync(file, JSON.stringify({ app: "fitness-tracker", data: { logs: { "w1-A": { done: true } } } }));
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByText("Import from file").click()]);
    await chooser.setFiles(file);
    await page.getByText(/backup from the OLD app/).waitFor();
    fs.unlinkSync(file);
  });

  await step("the laptop (a separate browser) sees the same data", async () => {
    const { ctx: laptop, page: lp } = await newPhone();
    await lp.setViewportSize({ width: 1280, height: 800 });
    await login(lp);
    await lp.getByText("logged 97.5kg × 5,4").waitFor();
    await lp.goto(BASE + "/#/history");
    await lp.getByText("felt strong").waitFor();
    await lp.getByTestId("bodyweight-history").getByText("83.1 kg").waitFor();
    await laptop.close();
  });

  await step("same session started on laptop AND phone: no duplicate, phone's save still lands", async () => {
    const { ctx: laptop, page: lp } = await newPhone();
    await login(lp);
    await lp.getByTestId("bodyweight-card").waitFor();
    await lp.goto(BASE + "/#/session/w2-A");
    await lp.getByTestId("notes").fill("from laptop");
    await expectSaved(lp);
    await page.goto(BASE + "/#/session/w2-A"); // phone loaded earlier and doesn't know about it
    await page.getByTestId("notes").fill("from phone");
    await expectSaved(page);
    const rows = db.workouts.filter((w) => w.plan_session_key === "w2-A");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].notes, "from phone");
    await laptop.close();
  });

  await phone.close();

  await step("after a redeploy the installed app loads the new version by itself", async () => {
    const ctx = await browser.newContext(); // service worker ON
    await ctx.route(FAKE_URL + "/**", fake.handler);
    const p = await ctx.newPage();
    await p.goto(BASE + "/");
    await p.getByText("Version aaaaaaa").waitFor();
    await p.evaluate(async () => { await navigator.serviceWorker.ready; });
    await p.reload(); // now served by the service worker (like the installed app offline)
    await p.getByText("Version aaaaaaa").waitFor();
    build("bbbbbbb2222222"); // the "redeploy"
    await p.reload(); // reopen the app
    await p.getByText("Version bbbbbbb").waitFor({ timeout: 15000 });
    await p.reload();
    await p.getByText("Version bbbbbbb").waitFor();
    await ctx.close();
  });

  console.log(`\nALL ${passed} END-TO-END CHECKS PASSED`);
} catch (e) {
  console.log("FAILED");
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  fs.rmSync(OUT, { recursive: true, force: true });
}
