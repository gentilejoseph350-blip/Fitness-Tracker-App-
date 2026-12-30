/* A stand-in for Garmin's Personal API, shaped like its published spec. Every figure is made up. */
import http from "node:http";

const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
export const GARMIN_KEY = "garmin-test-key-never-in-browser";

/** `days` maps a date to what Garmin has for it: { summary, sleep, hrv, vo2 }. `activities` is its list. */
export function startFakeGarmin(port) {
  const state = { days: new Map(), activities: [], passes: 0, asked: [], tokenStatus: 200, passHours: 24, down: [], refusePass: false };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x"), p = url.pathname, q = url.searchParams, send = (status, body, type = "application/json") => { res.writeHead(status, { "content-type": type }); res.end(typeof body === "string" ? body : JSON.stringify(body)); };
    if (p === "/personalapitoken-service/personal-api/personal-api-key/token") {
      if (req.method !== "POST" || req.headers.authorization !== "ApiKey " + GARMIN_KEY) return send(401, { message: "Unauthorized" });
      if (state.tokenStatus !== 200) return send(state.tokenStatus, state.tokenStatus === 429 ? { retryInSeconds: 1800 } : "");
      state.passes++;
      return send(200, part({ alg: "RS256" }) + "." + part({ exp: Math.floor(Date.now() / 1000) + state.passHours * 3600, n: state.passes }) + ".signature", "text/plain");
    }
    if (state.refusePass || !/^Bearer [\w-]+\.[\w-]+\.signature$/.test(req.headers.authorization || "")) return send(401, "");
    state.asked.push(p + url.search);
    if (state.down.some((x) => p.includes(x))) return send(503, "");
    const between = (from, to) => [...state.days].filter(([d]) => d >= from && d <= to).sort();
    if (p === "/usersummary-service/v2/dailysummaries") return send(200, { data: between(q.get("startDate"), q.get("endDate")).flatMap(([calendarDate, x]) => (x.summary ? [{ calendarDate, ...x.summary }] : [])) });
    if (p === "/sleep-service/sleep/dailySleepSummariesByDate") return send(200, between(q.get("startDate"), q.get("endDate")).flatMap(([calendarDate, x]) => (x.sleep ? [{ calendarDate, ...x.sleep }] : [])));
    const hrv = /^\/hrv-service\/hrv\/daily\/([\d-]+)\/([\d-]+)$/.exec(p);
    if (hrv) { const found = between(hrv[1], hrv[2]).flatMap(([calendarDate, x]) => (x.hrv ? [{ calendarDate, ...x.hrv }] : [])); return found.length ? send(200, { hrvSummaries: found }) : send(204, ""); }
    const max = /^\/metrics-service\/metrics\/maxmet\/daily\/([\d-]+)\/([\d-]+)$/.exec(p);
    if (max) return send(200, between(max[1], max[2]).flatMap(([calendarDate, x]) => (x.vo2 ? [{ generic: { calendarDate, vo2MaxPreciseValue: x.vo2, vo2MaxValue: Math.round(x.vo2) }, cycling: null, rowing: null }] : [])));
    if (p === "/activitylist-service/activities/search/activities") {
      const found = state.activities.filter((a) => a.startTimeLocal.slice(0, 10) >= q.get("startDate") && a.startTimeLocal.slice(0, 10) <= q.get("endDate")).sort((a, b) => (a.startTimeLocal < b.startTimeLocal ? 1 : -1));
      return send(200, found.slice(Number(q.get("start")), Number(q.get("start")) + Number(q.get("limit"))));
    }
    send(404, { message: "unknown " + p });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ state, server })));
}

const wobble = (i, by) => Math.round(Math.sin(i * 2.7) * by + Math.cos(i * 1.3) * by * 0.6);
/** A believable day, `i` days ago. Pass figures to change them. */
export function garminDay(i, { sleepHours, rest, hrv, steps, worn = true, hours = 24, vo2 = i % 6 === 2 ? Math.round((44.3 - i * 0.04) * 10) / 10 : undefined } = {}) {
  const asleep = Math.round((sleepHours ?? 7 + wobble(i, 0.5) + 0.25) * 3600), s = steps ?? 9200 + wobble(i, 1900);
  return {
    summary: { includesWellnessData: worn, wellnessChronology: { totalDurationInMillis: hours * 3600000 }, movement: { steps: { value: worn ? s : 0, goal: 9000 } }, calories: { burnedTotal: 2350 + Math.round(s / 22), burnedActive: Math.round(s / 22) + 150, burnedResting: 1980 },
      heartRate: { restingValue: rest ?? 54 + wobble(i, 1.4) }, stress: { avgLevel: 30 + wobble(i, 5) }, bodyBattery: { maxValue: 82 + wobble(i, 9), minValue: 16 }, intensityMinutes: { moderate: 22, vigorous: 14 } },
    sleep: { sleepTimeSeconds: asleep, deepSleepSeconds: Math.round(asleep * 0.18), lightSleepSeconds: Math.round(asleep * 0.58), remSleepSeconds: Math.round(asleep * 0.24), awakeSleepSeconds: 900, sleepScores: { overall: { value: 78 + wobble(i, 7) } } },
    hrv: { lastNightAvg: hrv ?? 62 + wobble(i, 4), weeklyAvg: 61, status: "BALANCED", baseline: { balancedLow: 54, balancedUpper: 71 } },
    vo2,   // only now and then, as a real watch does
  };
}
export const garminActivity = (activityId, date, time, typeKey, minutes, more = {}) => ({ activityId, activityName: "Glasgow " + typeKey, activityType: { typeKey }, startTimeLocal: date + " " + time + ":00", duration: minutes * 60, movingDuration: minutes * 57, calories: minutes * 9, averageHR: 128, maxHR: 164, activityTrainingLoad: minutes * 1.6, aerobicTrainingEffect: 2.9, anaerobicTrainingEffect: 0.6, hrTimeInZone_1: 600, hrTimeInZone_2: 900, hrTimeInZone_3: 1200, hrTimeInZone_4: 700, hrTimeInZone_5: 60, ...more });
