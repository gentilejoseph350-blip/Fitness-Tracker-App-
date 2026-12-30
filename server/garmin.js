/* Garmin, through its official Personal API and nothing else. The key you make in Garmin
   Connect lives only in Vercel (GARMIN_API_KEY) and never reaches the phone.

   - Garmin swaps the key for a pass that lasts a day. The pass is kept in this server's memory
     only, and reused, because Garmin limits how many it gives out.
   - Each request fetches up to 31 days: the day's figures, sleep, HRV, VO2 max and activities.
     Only the numbers the app shows are passed on. Where you were, and anything about your account, isn't.
   - It only reads. The app saves what comes back, with your own login.
   - Nothing is ever tried again in a loop. If Garmin says no, you're told what it said. */
import { checkLogin, fail, json } from "./login.js";

const GARMIN = "https://personal.connectapi.garmin.com";
const PASS = "/personalapitoken-service/personal-api/personal-api-key/token";
export const MAX_DAYS = 31;
const PAGE = 99, PAGES = 4, HOUR = 3600;   // the most activities Garmin sends at once, and how many times to ask

export function readGarminConfig(env) {
  const test = (env.GARMIN_TEST_URL || "").trim();   // for the automatic tests: this machine only
  return {
    key: (env.GARMIN_API_KEY || "").trim(), base: /^http:\/\/127\.0\.0\.1:\d+$/.test(test) ? test : GARMIN,
    supabaseUrl: (env.VITE_SUPABASE_URL || "").trim(), supabaseKey: (env.VITE_SUPABASE_PUBLISHABLE_KEY || "").trim(),
  };
}

// ---------------- the day pass ----------------
/** Something went wrong that the person should hear about. */
class Trouble extends Error { constructor(code, message) { super(message); this.code = code; } }
const DOWN = "Garmin isn't answering properly right now. Try again in a few minutes.";
const passes = new Map();   // key → { token, exp, from } while this server is awake
const asking = new Map();   // key → the request already on its way, so two at once share it
const now = () => Math.floor(Date.now() / 1000);

/** When a pass runs out, read from the pass itself. */
export function passEnds(token) {
  try { const exp = Number(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).exp); return exp > 0 ? exp : null; } catch { return null; }
}
async function send(url, init) {
  try { return await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(20000) }); } catch (e) {
    console.error("Garmin didn't answer:", e?.name);
    throw new Trouble("garmin_down", e?.name === "TimeoutError" ? "Garmin took too long to answer. Try again in a few minutes." : "Couldn't reach Garmin. Try again in a few minutes.");
  }
}
function waitText(r, text) {
  let s = Number(r.headers.get("retry-after"));
  if (!s) { try { s = Number(JSON.parse(text).retryInSeconds); } catch { /* it didn't say */ } }
  return s > 90 ? "in about " + (s > 5400 ? Math.round(s / 3600) + " hours" : Math.round(s / 60) + " minutes") : "in a few minutes";
}
async function newPass({ key, base }) {
  const r = await send(base + PASS, { method: "POST", headers: { accept: "*/*", authorization: "ApiKey " + key } });
  const text = (await r.text().catch(() => "")).trim();
  if (!r.ok) {
    console.error("Garmin wouldn't give a pass:", r.status, text ? "with a message" : "with no message");   // never logs the key
    if (r.status === 401 || r.status === 403) throw new Trouble("bad_key", "Garmin didn't accept the key. It may have run out or been deleted. Make a new one in Garmin Connect and put it in Vercel as GARMIN_API_KEY.");
    if (r.status === 429) throw new Trouble("busy", "Garmin is limiting how often the app can ask. Try again " + waitText(r, text) + ".");
    // Since 4 December 2026 Garmin has answered many cloud servers this way, with a good key.
    if (r.status === 500 && !text) throw new Trouble("refused", "Garmin turned our server away. Your key is probably fine: since 4 December Garmin has been refusing a lot of cloud servers, and hasn't said why. It may start working by itself, so try again tomorrow.");
    throw new Trouble("garmin_down", DOWN);
  }
  const token = text.replace(/^"|"$/g, ""), exp = passEnds(token);
  if (!exp) throw new Trouble("garmin_down", DOWN);
  const pass = { token, exp, from: now() };
  passes.set(key, pass);
  return pass;
}
function dayPass(cfg, again = false) {
  const have = passes.get(cfg.key);
  if (!again && have && have.exp - now() > HOUR) return Promise.resolve(have);
  if (!asking.has(cfg.key)) asking.set(cfg.key, newPass(cfg).finally(() => asking.delete(cfg.key)));
  return asking.get(cfg.key);
}
/** A pass normally lasts a full day. A shorter one means the key itself is about to run out. */
const keyEnds = (p) => (p.exp - p.from < 23 * HOUR ? new Date(p.exp * 1000).toISOString() : null);

// ---------------- what's kept from each answer ----------------
const n = (v, digits = 0) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** digits) / 10 ** digits : undefined);
/** The same, for figures where zero or less means "not measured". */
const pos = (v, digits) => { const x = n(v, digits); return x > 0 ? x : undefined; };
const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
/** "23:10" from a local time, which Garmin sends as text or as milliseconds. */
function clock(v) {
  const text = typeof v === "number" || /^\d{12,14}$/.test(v || "") ? new Date(Number(v)).toISOString() : String(v || "");
  return /[T ](\d\d:\d\d)/.exec(text)?.[1];
}
const words = (k) => { const t = String(k || "").toLowerCase().replace(/_/g, " ").trim(); return t && t.replace(/^./, (c) => c.toUpperCase()); };
const isDay = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

export function dayFigures(d) {
  // Without the watch on, Garmin's steps are 0 and "burned" is a guess, so there's nothing to keep.
  if (d.includesWellnessData === false) return {};
  const c = d.calories || {};
  return some({
    hours: pos(d.wellnessChronology?.totalDurationInMillis / 3600000, 1), steps: n(d.movement?.steps?.value), step_goal: pos(d.movement?.steps?.goal),
    kcal_total: pos(c.burnedTotal), kcal_active: n(c.burnedActive), kcal_resting: pos(c.burnedResting),
    hr_rest: pos(d.heartRate?.restingValue), stress: pos(d.stress?.avgLevel), battery_high: pos(d.bodyBattery?.maxValue), battery_low: pos(d.bodyBattery?.minValue),
    minutes_moderate: n(d.intensityMinutes?.moderate), minutes_vigorous: n(d.intensityMinutes?.vigorous),
  });
}
export function sleepFigures(x) {
  if (!(x.sleepTimeSeconds > 0)) return {};
  return some({
    sleep_s: n(x.sleepTimeSeconds), deep_s: n(x.deepSleepSeconds), light_s: n(x.lightSleepSeconds), rem_s: n(x.remSleepSeconds), awake_s: n(x.awakeSleepSeconds),
    nap_s: pos(x.napTimeSeconds), sleep_score: pos(x.sleepScores?.overall?.value), bed: clock(x.sleepStartTimestampLocal), up: clock(x.sleepEndTimestampLocal),
  });
}
export function hrvFigures(h) {
  const status = String(h.status || "").toLowerCase();
  return some({ hrv: pos(h.lastNightAvg), hrv_week: pos(h.weeklyAvg), hrv_status: /^(poor|low|unbalanced|balanced)$/.test(status) ? status : undefined, hrv_from: pos(h.baseline?.balancedLow), hrv_to: pos(h.baseline?.balancedUpper) });
}
/** VO2 max, on the days the watch worked one out: from running and walking, or cycling if that's
    all there is. */
export function vo2Figures(v) {
  const x = v.generic || v.cycling || v.rowing || {};
  return { date: x.calendarDate, figures: some({ vo2: pos(x.vo2MaxPreciseValue, 1) ?? pos(x.vo2MaxValue, 1) }) };
}
/** `name` can hold the town you ran in, so the app never puts it on a picture to share. */
export function activity(a) {
  const id = String(a.activityId ?? ""), [date, time] = String(a.startTimeLocal || "").split(/[ T]/);
  if (!/^\d{1,20}$/.test(id) || !isDay(date)) return null;
  const zones = [1, 2, 3, 4, 5].map((z) => n(a["hrTimeInZone_" + z]) || 0);
  const lifts = (a.summarizedExerciseSets || []).slice(0, 30).map((s) => some({ name: words(s.subCategory || s.category) || undefined, sets: pos(s.sets), reps: pos(s.reps), kg: pos(s.maxWeight / 1000, 2) })).filter((s) => s.name);
  return { garminId: id, date, data: some({
    name: String(a.activityName || "").slice(0, 120) || undefined, type: String(a.activityType?.typeKey || "other").toLowerCase().slice(0, 60), start: /^\d\d:\d\d/.exec(time || "")?.[0],
    seconds: pos(a.duration), moving_s: pos(a.movingDuration), metres: pos(a.distance), kcal: pos(a.calories), hr_avg: pos(a.averageHR), hr_max: pos(a.maxHR),
    load: pos(a.activityTrainingLoad), aerobic: pos(a.aerobicTrainingEffect, 1), anaerobic: pos(a.anaerobicTrainingEffect, 1), vo2max: pos(a.vO2MaxValue, 1),
    steps: pos(a.steps), sets: pos(a.activeSets), reps: pos(a.totalReps), lifts: lifts.length ? lifts : undefined, zones: zones.some(Boolean) ? zones : undefined,
    pool_m: pos(a.poolLength / 100, 2), lengths: pos(a.activeLengths), elevation_m: pos(a.elevationGain), battery_change: n(a.differenceBodyBattery) || undefined,
  }) };
}

// ---------------- fetching ----------------
async function get(cfg, pass, path) {
  const r = await send(cfg.base + path, { headers: { accept: "application/json", authorization: "Bearer " + pass.token } });
  const text = await r.text().catch(() => "");
  if (r.status === 401 || r.status === 403) throw new Trouble("no_entry", "Garmin didn't accept the app's pass.");
  if (r.status === 429) throw new Trouble("busy", "Garmin is limiting how often the app can ask. Try again " + waitText(r, text) + ".");
  if (!r.ok) { console.error("Garmin answered", r.status, "for", path.split("?")[0].replace(/\d{4}-\d\d-\d\d/g, "date")); throw new Trouble("garmin_down", DOWN); }
  if (!text.trim()) return null;   // "no content": it has nothing for those days
  try { return JSON.parse(text); } catch { throw new Trouble("garmin_down", DOWN); }
}
async function activities(cfg, pass, from, to) {
  const out = [];
  for (let i = 0; i < PAGES; i++) {
    const page = await get(cfg, pass, "/activitylist-service/activities/search/activities?start=" + i * PAGE + "&limit=" + PAGE + "&startDate=" + from + "&endDate=" + to);
    out.push(...(Array.isArray(page) ? page : []));
    if (!Array.isArray(page) || page.length < PAGE) break;
  }
  return out;
}
const list = (x) => (Array.isArray(x) ? x : []);
/** Everything for those days. A part that fails is named in `missing`, and the rest still comes. */
export async function fetchDays(cfg, pass, from, to) {
  const span = "startDate=" + from + "&endDate=" + to;
  const asks = {
    days: get(cfg, pass, "/usersummary-service/v2/dailysummaries?" + span).then((x) => list(x?.data ?? x)),
    sleep: get(cfg, pass, "/sleep-service/sleep/dailySleepSummariesByDate?" + span).then(list),
    hrv: get(cfg, pass, "/hrv-service/hrv/daily/" + from + "/" + to).then((x) => list(x?.hrvSummaries)),
    vo2: get(cfg, pass, "/metrics-service/metrics/maxmet/daily/" + from + "/" + to).then(list),
    activities: activities(cfg, pass, from, to),
  };
  const names = Object.keys(asks), got = await Promise.allSettled(Object.values(asks)), part = {}, missing = [], errors = [];
  got.forEach((r, i) => { if (r.status === "fulfilled") part[names[i]] = r.value; else { missing.push(names[i]); errors.push(r.reason); } });
  if (missing.length === names.length) throw errors.find((e) => e instanceof Trouble && e.code !== "garmin_down") || errors[0];

  const byDay = new Map(), into = (d, figures) => { if (isDay(d) && d >= from && d <= to && Object.keys(figures).length) byDay.set(d, { ...byDay.get(d), ...figures }); };
  for (const d of part.days || []) into(d.calendarDate, dayFigures(d));
  for (const d of part.sleep || []) into(d.calendarDate, sleepFigures(d));
  for (const d of part.hrv || []) into(d.calendarDate, hrvFigures(d));
  for (const v of part.vo2 || []) { const { date, figures } = vo2Figures(v || {}); into(date, figures); }
  return {
    days: [...byDay].map(([date, data]) => ({ date, data })).sort((a, b) => (a.date < b.date ? -1 : 1)),
    activities: (part.activities || []).map(activity).filter(Boolean), missing,
  };
}

const dayNumber = (d) => Date.parse(d + "T00:00:00Z") / 86400000;
export function readAsk(body) {
  const from = body?.from, to = body?.to;
  if (!isDay(from) || !isDay(to)) return null;
  const days = dayNumber(to) - dayNumber(from) + 1;
  return days >= 1 && days <= MAX_DAYS ? { from, to } : null;
}

/** GET: is it set up, and does Garmin let our server in? POST {from, to}: those days. */
export async function handle(request, env) {
  const cfg = readGarminConfig(env), body = request.method === "POST" ? await request.json().catch(() => null) : null;
  const who = await checkLogin(request, cfg, "Garmin");
  if (who.no) return who.no;
  if (!cfg.key) return fail(503, "not_configured", "Garmin isn't set up yet.");
  const ask = request.method === "POST" ? readAsk(body) : null;
  if (request.method === "POST" && !ask) return fail(400, "bad_request", "That request wasn't valid. Reload the app and try again.");
  try {
    let pass = await dayPass(cfg);
    if (!ask) return json(200, { ready: true, keyEnds: keyEnds(pass) });
    const fresh = now() - pass.from < 5;
    let got;
    try { got = await fetchDays(cfg, pass, ask.from, ask.to); } catch (e) {
      // A pass from memory can stop working early. Get a new one, once.
      if (e?.code !== "no_entry" || fresh) throw e;
      pass = await dayPass(cfg, true);
      got = await fetchDays(cfg, pass, ask.from, ask.to);
    }
    return json(200, { ...got, keyEnds: keyEnds(pass) });
  } catch (e) {
    if (!(e instanceof Trouble)) { console.error("Garmin request failed:", e?.name); return fail(500, "broken", "Something went wrong on the server. Try again."); }
    return fail(502, e.code, e.code === "no_entry" ? "Garmin gave the app a pass, then didn't accept it. Try again in a few minutes." : e.message);
  }
}
