/* Sign in on a day you choose, with the made-up data already in the pretend database. The test
   file has to swap the real database for memory-db first (see the top of that file). */
import { expect, vi } from "vitest";
import { db } from "./memory-db";
import { exampleData } from "./example-data.mjs";
import type { FakeDay } from "../e2e/fake-garmin.mjs";
import * as Store from "../../src/data/store";
// @ts-expect-error the server is plain JavaScript on purpose
import * as server from "../../server/garmin.js";

const figuresFor = (x: FakeDay) => ({ ...(x.summary && server.dayFigures(x.summary)), ...(x.sleep && server.sleepFigures(x.sleep)), ...(x.hrv && server.hrvFigures(x.hrv)), ...server.vo2Figures({ generic: { calendarDate: "", vo2MaxPreciseValue: x.vo2 } }).figures });
export async function start(today: string, options: Parameters<typeof exampleData>[2] = {}, change?: (d: ReturnType<typeof exampleData>) => void) {
  vi.setSystemTime(new Date(today + "T14:00:00"));
  const d = exampleData("me", today, options); change?.(d);
  db.tables = { ...structuredClone(d.rows), user_settings: [{ user_id: "me", coach_notes: "", prefs: options.watch === false ? {} : { garmin: { lastSyncAt: new Date(today + "T09:00:00").toISOString(), keyEnds: null } } }],
    garmin_days: options.watch === false ? [] : [...d.days].map(([day, x], i) => ({ id: "00000000-0000-4000-8000-" + String(i).padStart(12, "0"), user_id: "me", day, data: figuresFor(x), created_at: day + "T09:00:00Z" })),
    garmin_activities: options.watch === false ? [] : d.activities.map((a, i) => { const x = server.activity(a); return { id: "11111111-0000-4000-8000-" + String(i).padStart(12, "0"), user_id: "me", garmin_id: x.garminId, day: x.date, data: x.data, workout_id: null, link_by: "", created_at: x.date + "T21:00:00Z" }; }) };
  await Store.load({ id: "me" });
  expect(Store.getLoadError()).toBeFalsy();
  return d;
}
/** Wait until everything has been saved. */
export const settled = async () => { for (let i = 0; i < 200 && (Store.queue.busy() || Store.queue.unsavedCount()); i++) await new Promise((r) => setTimeout(r, 5)); expect(Store.queue.unsavedCount()).toBe(0); };
