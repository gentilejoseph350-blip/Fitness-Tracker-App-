/* Made-up data for tests: some weeks of training, food, weigh-ins, scans and watch figures, in
   the shape of the database's own rows. Nobody's real figures are ever kept in this repo. */
import { randomUUID } from "node:crypto";
import { garminActivity, garminDay } from "../e2e/fake-garmin.mjs";
import { examplePlan } from "./example-plan.mjs";

const add = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const mondayOf = (d) => add(d, -((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7));

/** Each week: Legs A on Monday (up 2.5 kg every time), a class on Tuesday, Push on Thursday
    (bench stops going up after 5 weeks), a swim every other Friday, and football on Sunday,
    which only the watch knows about. Weight comes down 0.35 kg a week, weighed every other day.
    `missed` leaves out the week before this one. */
export function exampleData(userId, today, { weeks = 9, watch = true, food = true, missed = false } = {}) {
  const start = add(mondayOf(today), -7 * (weeks - 1)), plan = { ...examplePlan(start), goal: "Get to 78 kg without losing strength.", goalKg: 78 };
  const rows = { plans: [], workouts: [], sets: [], bodyweight: [], food_entries: [], check_ins: [] }, days = new Map(), activities = [];
  rows.plans.push({ id: plan.id, user_id: userId, name: plan.name, starts_on: plan.startsOn, ends_on: plan.endsOn, doc: plan, activated_at: start + "T08:00:00Z", created_at: start + "T08:00:00Z" });
  const log = (key, date, sets = {}, more = {}) => {
    const x = plan.sessions.find((s) => s.key === key), id = randomUUID(), snap = { key, name: x.name, type: x.type, minutes: x.minutes, items: x.items.length ? x.items : x.stages?.[0].items || [], ...(x.stages ? { stage: x.stages[0].name } : {}) };
    rows.workouts.push({ id, user_id: userId, plan_version: "plan:" + plan.id, plan_session_key: key + "@" + date, performed_on: date, completed: true, completed_at: date + "T19:05:00Z", notes: "", title: x.name, session_type: x.type, plan_snapshot: snap, minutes: x.minutes, effort: "solid", conditioning_format: null, created_at: date + "T18:00:00Z", ...more });
    for (const [exercise, list] of Object.entries(sets)) list.forEach(([kg, reps, effort], i) => rows.sets.push({ id: randomUUID(), user_id: userId, workout_id: id, kind: "main", exercise, segment_index: 0, set_index: i, weight_kg: kg, reps, done: true, effort: effort || "solid", note: "", created_at: date + "T18:10:00Z" }));
  };
  let id = 1000;
  for (let w = 0; w < weeks; w++) {
    const at = (i) => add(start, w * 7 + i), can = (i) => at(i) <= today && !(missed && w === weeks - 2), record = (i, ...a) => activities.push(garminActivity(id++, at(i), ...a)), bench = 60 + Math.min(w, 4) * 2.5, squat = 80 + w * 2.5;
    if (can(0)) { log("legs-a", at(0), { "Back squat": [[squat, 6], [squat, 6], [squat, 5, "grind"]] }); record(0, "18:00", "strength_training", 63); }
    if (can(1)) { log("class", at(1), {}, { minutes: null }); record(1, "18:10", "mixed_martial_arts", 47); }
    if (can(3)) { log("push", at(3), { "Bench press": [[bench, 8], [bench, 7], [bench, 6, "grind"]], Dips: [[w > 4 ? 5 : null, 8], [null, 8]], "Lateral raise": [[8, 14], [8, 12]] }); record(3, "18:05", "strength_training", 55); }
    if (can(4) && w % 2) { log("swim", at(4)); record(4, "18:20", "lap_swimming", 34, { distance: 600, poolLength: 2500, activeLengths: 24 }); }
    if (can(6)) record(6, "10:00", "soccer", 62, { distance: 5230 });
  }
  for (let n = 0, d = start; d <= today; d = add(start, ++n)) {
    const i = Math.round((Date.parse(today) - Date.parse(d)) / 86400000);   // days ago
    if (n % 2 === 0) rows.bodyweight.push({ id: randomUUID(), user_id: userId, measured_on: d, weight_kg: Math.round((84.5 - n * 0.05 + Math.sin(n * 1.9) * 0.4) * 10) / 10, created_at: d + "T07:00:00Z" });
    if (food && i % 9 !== 4) for (const [meal, name, kcal, p, c, f] of [["breakfast", "Porridge and whey", 420, 34, 52, 9], ["lunch", "Chicken wrap", 560, 42, 55, 17], ["dinner", "Chilli and rice", 780, 48, 92, 21], ["snacks", "Yoghurt and berries", 280, 24, 30, 6]].slice(0, i ? 4 : 2)) rows.food_entries.push({ id: randomUUID(), user_id: userId, eaten_on: d, meal, name, brand: "", amount: 1, unit: "serving", kcal, protein_g: p, carbs_g: c, fat_g: f, estimated: false, ref: "", source: "app", created_at: d + "T12:00:00Z" });
    if (watch) days.set(d, garminDay(i, i ? {} : { hours: 11, steps: 4210 }));
  }
  for (const [i, muscle, fat, pct] of [[60, 35.8, 17.2, 20.4], [30, 36, 15.9, 19.2], [3, 36.3, 14.6, 17.9]]) if (add(today, -i) >= start) rows.check_ins.push({ id: randomUUID(), user_id: userId, kind: "body_scan", measured_on: add(today, -i), result: { muscle_kg: muscle, fat_kg: fat, body_fat_pct: pct, weight_kg: 82 }, note: "", created_at: add(today, -i) + "T09:00:00Z" });
  return { plan, start, rows, days, activities };
}
