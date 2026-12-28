/* A tiny in-memory stand-in for Supabase (login + the few database calls the app makes),
   plugged into the browser with Playwright's request interception. Used only by tests —
   it lets us prove saving/failing/retrying end-to-end without a real Supabase project. */
import { randomUUID } from "node:crypto";

export const FAKE_URL = "https://fake-project.supabase.co";
const USER = { id: "11111111-1111-1111-1111-111111111111", email: "joe@example.com" };
const UNIQUE = {
  workouts: [["user_id", "plan_version", "plan_session_key"]],
  sets: [["workout_id", "kind", "exercise", "set_index"]],
  bodyweight: [["user_id", "measured_on"]],
  user_settings: [["user_id"]],
  one_rep_maxes: [], plans: [], plan_changes: [], chat_messages: [], check_ins: [],
  food_entries: [], foods: [], saved_meals: [], progress_photos: [["user_id", "path"]], garmin_days: [["user_id", "day"]], garmin_activities: [["user_id", "garmin_id"]],
};
/* What the FAT2FIT database update adds. With state.oldDatabase on, these don't exist. */
const NEW_TABLES = ["plans", "plan_changes", "chat_messages"];
const NEW_COLUMNS = { user_settings: ["coach_notes"], workouts: ["title", "session_type", "plan_snapshot", "minutes", "effort"], sets: ["seconds", "distance_m", "effort"] };

/* What the stage 1 update adds. With state.noStage1 on, these don't exist. */
const STAGE1_TABLES = ["check_ins"];
const STAGE1_COLUMNS = { user_settings: ["prefs"], sets: ["note"] };

/* What the stage 2 update adds. With state.noStage2 on, these don't exist. */
const STAGE2_TABLES = ["food_entries", "foods", "saved_meals", "progress_photos", "garmin_days", "garmin_activities"];

function b64url(o) { return Buffer.from(JSON.stringify(o)).toString("base64url"); }
function jwt(now) {
  return b64url({ alg: "HS256", typ: "JWT" }) + "." + b64url({ sub: USER.id, role: "authenticated", aud: "authenticated", exp: now + 3600, iat: now, email: USER.email }) + ".sig";
}

export function createFakeSupabase() {
  const db = { user_settings: [], workouts: [], sets: [], bodyweight: [], one_rep_maxes: [], plans: [], plan_changes: [], chat_messages: [], check_ins: [], food_entries: [], foods: [], saved_meals: [], progress_photos: [], garmin_days: [], garmin_activities: [] };
  /* Private storage: path → { bytes, type, at }. noBucket = the folder was never made. */
  const files = new Map();
  const state = { db, files, noBucket: false, failFiles: false, keepFiles: false, uploads: 0, downloads: 0, offline: false, failWrites: false, hangWrites: false, oldDatabase: false, noStage1: false, noStage2: false, refuseRefresh: false, writes: 0, refreshes: 0 };

  function json(route, status, body) {
    return route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-expose-headers": "*" }, body: JSON.stringify(body) });
  }
  function filterRows(rows, params) {
    let out = rows;
    for (const [k, v] of params) {
      if (["select", "order", "offset", "limit", "on_conflict", "columns"].includes(k)) continue;
      if (v.startsWith("eq.")) out = out.filter((r) => String(r[k]) === v.slice(3));
      else if (v.startsWith("neq.")) out = out.filter((r) => String(r[k]) !== v.slice(4));
      else if (v.startsWith("lte.")) out = out.filter((r) => String(r[k]) <= v.slice(4));
      else throw new Error("test: unknown filter " + k + "=" + v);
    }
    const order = params.get("order");
    if (order) { const col = order.split(".")[0]; out = [...out].sort((a, b) => String(a[col] ?? "").localeCompare(String(b[col] ?? ""))); }
    const offset = Number(params.get("offset") || 0);
    const limit = params.has("limit") ? Number(params.get("limit")) : out.length;
    return out.slice(offset, offset + limit);
  }

  /** The few calls the app makes to Supabase Storage, with the rules the real folder has. */
  async function storage(route, req, url) {
    const no = (status, message) => json(route, 400, { statusCode: String(status), error: message, message });
    if (!/^Bearer eyJ/.test(req.headers().authorization || "")) return no(403, "new row violates row-level security policy");
    if (state.noBucket) return no(404, "Bucket not found");
    const base = "/storage/v1/object/", rest = decodeURIComponent(url.pathname.slice(base.length)), mine = (p) => p.startsWith(USER.id + "/");
    if (rest === "list/progress-photos") {
      const { prefix, limit, offset } = JSON.parse(req.postData()), all = [...files].filter(([p]) => p.startsWith(prefix + "/") && mine(p)).sort();
      return json(route, 200, all.slice(offset, offset + limit).map(([p, f]) => ({ name: p.split("/")[1], id: p, created_at: f.at, updated_at: f.at, metadata: { size: f.bytes.length, mimetype: f.type } })));
    }
    if (req.method() === "DELETE" && rest === "progress-photos") {
      if (state.failFiles) return no(500, "Internal error (test)");
      const gone = JSON.parse(req.postData()).prefixes.filter((p) => mine(p) && files.has(p) && !state.keepFiles);
      for (const p of gone) files.delete(p);
      return json(route, 200, gone.map((name) => ({ name })));
    }
    const path = rest.replace(/^progress-photos\//, "");
    if (req.method() === "GET") {
      const f = mine(path) && files.get(path);
      if (!f) return no(404, "Object not found");
      state.downloads++;
      return route.fulfill({ status: 200, contentType: f.type, headers: { "access-control-allow-origin": "*", "cache-control": "max-age=0" }, body: f.bytes });
    }
    if (req.method() === "POST") {
      if (state.failFiles) return no(500, "Internal error (test)");
      const form = await new Response(req.postDataBuffer(), { headers: { "content-type": req.headers()["content-type"] } }).formData(), file = form.get("");
      if (!mine(path)) return no(403, "new row violates row-level security policy");
      if (file.type !== "image/jpeg") return no(415, "mime type " + file.type + " is not supported");
      if (file.size > 3145728) return no(413, "The object exceeded the maximum allowed size");
      if (files.has(path) && req.headers()["x-upsert"] !== "true") return no(409, "The resource already exists");
      files.set(path, { bytes: Buffer.from(await file.arrayBuffer()), type: file.type, at: new Date().toISOString() });
      state.uploads++;
      return json(route, 200, { Id: randomUUID(), Key: "progress-photos/" + path });
    }
    return no(405, "method");
  }

  async function handler(route) {
    const req = route.request();
    const url = new URL(req.url());
    // Interception answers before the browser's offline switch applies, so model it here.
    if (state.offline) return route.abort("internetdisconnected");
    if (req.method() === "OPTIONS") return json(route, 200, {});

    if (url.pathname === "/auth/v1/token") {
      const body = JSON.parse(req.postData() || "{}");
      const refresh = url.searchParams.get("grant_type") === "refresh_token";
      if (refresh) state.refreshes++;
      if (refresh && state.refuseRefresh) return json(route, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
      const now = Math.floor((state.clock ? state.clock() : Date.now()) / 1000);
      if (!refresh && (body.email !== USER.email || body.password !== "correct-horse")) return json(route, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
      return json(route, 200, {
        access_token: jwt(now), token_type: "bearer", expires_in: 3600, expires_at: now + 3600,
        refresh_token: "refresh-" + randomUUID(),
        user: { id: USER.id, aud: "authenticated", role: "authenticated", email: USER.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
      });
    }
    if (url.pathname === "/auth/v1/logout") return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
    if (url.pathname === "/auth/v1/user") return json(route, 200, { id: USER.id, email: USER.email, aud: "authenticated" });

    if (url.pathname.startsWith("/storage/v1/object/")) return storage(route, req, url);
    const m = /^\/rest\/v1\/(\w+)$/.exec(url.pathname);
    if (!m || !(m[1] in db)) return json(route, 404, { message: "unknown " + url.pathname });
    const noStage1 = state.oldDatabase || state.noStage1, noStage2 = noStage1 || state.noStage2;
    if ((state.oldDatabase && NEW_TABLES.includes(m[1])) || (noStage1 && STAGE1_TABLES.includes(m[1])) || (noStage2 && STAGE2_TABLES.includes(m[1]))) return json(route, 404, { code: "PGRST205", message: "Could not find the table 'public." + m[1] + "' in the schema cache" });
    const table = db[m[1]];

    if (req.method() === "GET") return json(route, 200, filterRows(table, url.searchParams));

    if (req.method() === "DELETE") {
      if (state.hangWrites) return;
      if (state.failWrites) return json(route, 503, { message: "Service unavailable (test)" });
      const gone = filterRows(table, url.searchParams);
      const dated = [...url.searchParams.values()].some((v) => v.startsWith("lte."));   // clearing up to a date
      if (gone.length === table.length && gone.length > 1 && !dated) return json(route, 400, { message: "test: refusing a delete that matches everything" });
      for (const r of gone) table.splice(table.indexOf(r), 1);
      if (m[1] === "workouts") db.sets = state.db.sets = db.sets.filter((x) => !gone.some((w) => w.id === x.workout_id)); // cascades
      state.writes++;
      return json(route, 200, gone);
    }

    if (req.method() === "POST") {
      if (state.hangWrites) return; // never answer — the app must time out by itself
      if (state.failWrites) return json(route, 503, { message: "Service unavailable (test)" });
      let rows = JSON.parse(req.postData() || "[]");
      if (!Array.isArray(rows)) rows = [rows];
      const conflict = (url.searchParams.get("on_conflict") || "id").split(",");
      const has = (cols) => (cols[m[1]] || []).find((c) => rows.some((r) => c in r));
      const missing = (state.oldDatabase && has(NEW_COLUMNS)) || (noStage1 && has(STAGE1_COLUMNS));
      if (missing) return json(route, 400, { code: "PGRST204", message: "Could not find the '" + missing + "' column" });
      const out = [];
      for (const r0 of rows) {
        const r = { ...r0, user_id: r0.user_id || USER.id };
        if (r.user_id !== USER.id) return json(route, 403, { code: "42501", message: "new row violates row-level security policy" });
        if (m[1] === "sets" && !db.workouts.some((w) => w.id === r.workout_id)) return json(route, 409, { code: "23503", message: "violates foreign key constraint" });
        const idx = table.findIndex((x) => conflict.every((c) => String(x[c]) === String(r[c])));
        if (idx === -1) {
          // other unique constraints still apply (like the real database)
          for (const u of UNIQUE[m[1]]) {
            if (u.join() === conflict.join()) continue;
            if (table.some((x) => u.every((c) => String(x[c]) === String(r[c])))) return json(route, 409, { code: "23505", message: "duplicate key value violates unique constraint" });
          }
          const row = { id: randomUUID(), created_at: new Date().toISOString(), ...r, updated_at: new Date().toISOString() };
          table.push(row); out.push(row);
        } else {
          table[idx] = { ...table[idx], ...r, updated_at: new Date().toISOString() }; out.push(table[idx]);
        }
      }
      state.writes++;
      return json(route, 201, out);
    }
    return json(route, 405, { message: "method" });
  }
  return { state, handler, USER };
}
