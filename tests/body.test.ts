import { describe, expect, it } from "vitest";
import { limbsOf, readScanCsv, scanDoubt, typedFrom } from "../src/lib/bodyscan";
import { daily, dateTicks, nearest, ticks } from "../src/lib/charts";
import { figureText, readResult, resultText, whatFor } from "../src/lib/checkins";
import { readDates } from "../src/lib/csv";
import { apart, ofPose, photosByDay } from "../src/data/photos";
import type { Photo, Pose } from "../src/data/tables";
// @ts-expect-error the server is plain JavaScript on purpose
import { kindWords } from "../server/read.js";

describe("InBody files", () => {
  it("reads the phone app's layout, newest first, and says what it left out", () => {
    const r = readScanCsv("date,Measurement device.,Weight(kg),Skeletal Muscle Mass(kg),Body Fat Mass(kg),Percent Body Fat(%),Basal Metabolic Rate(kJ),Right Arm Lean Mass(kg)\n20261021093012,X,98.1,39,26.7,27.2,8000,3.9\n20261226070000,X,94.6,39.8,22.4,23.7,8075,4.1\n20261101070000,X,-,-,-,-,-,-\n");
    expect(r).toEqual({ skipped: 1, converted: false, scans: [
      { date: "2026-12-26", result: { weight_kg: 94.6, muscle_kg: 39.8, fat_kg: 22.4, body_fat_pct: 23.7, bmr_kcal: 1929.97, lean_right_arm: 4.1 } },
      { date: "2026-10-21", result: { weight_kg: 98.1, muscle_kg: 39, fat_kg: 26.7, body_fat_pct: 27.2, bmr_kcal: 1912.05, lean_right_arm: 3.9 } },
    ] });
  });
  it("reads the gym software's layout, without mixing up ranges, targets and single limbs", () => {
    const head = '"1. Name","4. Date of Birth","13. Test Date / Time","14. Weight","15. Lower Limit (Weight Normal Range)","32. BFM (Body Fat Mass)","35. FFM (Fat Free Mass)","38. SMM (Skeletal Muscle Mass)","41. BMI (Body Mass Index)","44. PBF (Percent Body Fat)","50. BFM of Right Arm","90. InBody Score","91. Target Weight","95. BMR (Basal Metabolic Rate)","98. WHR (Waist-Hip Ratio)","101. VFL (Visceral Fat Level)"';
    expect(readScanCsv(head + '\n"A","2006.02.03","2026.12.26 09:30:12","94.6","60","22.4","72.2","39.8","28.1","23.7","1.2","78","80","1930","0.93","9"').scans).toEqual([{ date: "2026-12-26", result: { weight_kg: 94.6, fat_kg: 22.4, muscle_kg: 39.8, bmi: 28.1, body_fat_pct: 23.7, score: 78, bmr_kcal: 1930, waist_hip: 0.93, visceral_level: 9 } }]);
  });
  it("reads each arm, each leg and the middle, by weight and never by per cent or fat", () => {
    const phone = readScanCsv("date,Weight(kg),Percent Body Fat(%),Right Arm Lean Mass(kg),Left Arm Lean Mass(kg),Trunk Lean Mass(kg),Right leg Lean Mass(kg),Left leg Lean Mass(kg),Right Arm Fat Mass(kg),Leg Lean Mass(%)\n20261226070000,94.6,23.7,4.1,4.02,31.5,10.9,10.8,1.2,34\n").scans[0].result;
    expect(limbsOf(phone)).toEqual({ right_arm: 4.1, left_arm: 4.02, trunk: 31.5, right_leg: 10.9, left_leg: 10.8 });
    const gym = readScanCsv('"13. Test Date / Time","14. Weight","44. PBF (Percent Body Fat)","60. FFM of Right Arm","61. FFM% of Right Arm","62. FFM of Trunk","70. BFM of Trunk"\n"2026.12.26 09:30:12","94.6","23.7","4.1","108.2","31.5","12"').scans[0].result;
    expect(limbsOf(gym)).toEqual({ right_arm: 4.1, trunk: 31.5 }); expect(limbsOf({ weight_kg: 94.6 })).toBeNull();
    // Off a photo they come as a list. A part it couldn't read is left out, and nonsense isn't filled in.
    expect(typedFrom({ weight_kg: 94.6, lean: [{ part: "left_arm", kg: 4.02 }, { part: "trunk", kg: 31.5 }, { part: "tail", kg: 3 }, { part: "left_leg", kg: null }] })).toEqual({ weight_kg: "94.6", lean_left_arm: "4.02", lean_trunk: "31.5" });
    expect(readResult("body_scan", { lean_left_arm: "31" })).toMatchObject({ problem: expect.stringMatching(/left arm 31 doesn't look right/) });
  });
  it("turns pounds into kg", () => {
    const r = readScanCsv("Date,Weight (lb),SMM (lb),Percent Body Fat\n26/12/2026,208.6,87.7,23.7\n");
    expect(r.converted).toBe(true); expect(r.scans[0]).toEqual({ date: "2026-12-26", result: { weight_kg: 94.62, muscle_kg: 39.78, body_fat_pct: 23.7 } });
  });
  it("says so when the file isn't a body scan, or has no dates", () => {
    expect(() => readScanCsv("name,colour\na,b")).toThrow(/doesn't have body scan figures/);
    expect(() => readScanCsv("Weight(kg),Body Fat Mass(kg)\n94,22")).toThrow(/when each scan was/);
  });
  it("only fills in what was read, and spots figures that don't agree", () => {
    expect(typedFrom({ found: true, date: "2026-12-26", weight_kg: 94.6, muscle_kg: null, fat_kg: NaN, body_fat_pct: 23.7 })).toEqual({ weight_kg: "94.6", body_fat_pct: "23.7" });
    expect(scanDoubt({ weight_kg: 94.6, fat_kg: 22.4, body_fat_pct: 23.7 })).toBeNull();
    expect(scanDoubt({ weight_kg: 94.6, fat_kg: 22.4, body_fat_pct: 28.7 })).toMatch(/would be 23.7%, not 28.7%/);
    expect(scanDoubt({ weight_kg: 60, fat_kg: 22.4, muscle_kg: 39.8 })).toMatch(/more than the weight/);
  });
  it("keeps the extra figures out of the short version", () => {
    const got = readResult("body_scan", { weight_kg: "94,6", score: "78", visceral_level: "9" });
    expect(got).toEqual({ result: { weight_kg: 94.6, score: 78, visceral_level: 9 } });
    const c = { kind: "body_scan" as const, result: { weight_kg: 94.6, score: 78, visceral_level: 9 } };
    expect([resultText(c), resultText(c, true)]).toEqual(["Weight 94.6 kg", "Weight 94.6 kg, InBody score 78, visceral fat level 9"]);
    expect([figureText("body_fat_pct", 18), figureText("water_l", 52.9)]).toEqual(["18%", "52.9 litres"]);
    expect(readDates(["20270131", "202701310930", "20271399"])).toEqual(["2027-01-31", "2027-01-31", null]);
    expect(whatFor("Progress photos, front and side")).toBe("photos");
  });
});

describe("charts", () => {
  it("has round numbers up the side that take everything in", () => {
    expect(ticks(94.1, 97.3)).toEqual([94, 95, 96, 97, 98]);
    expect(ticks(0, 3, true)).toEqual([0, 1, 2, 3]);
    expect(ticks(0, 2350)).toEqual([0, 1000, 2000, 3000]);
    for (const [a, b] of [[78, 141], [0, 0.4], [1.1, 1.1], [-3, 5], [99.97, 100.02]]) { const t = ticks(a, b); expect(t[0]).toBeLessThanOrEqual(a); expect(t[t.length - 1]).toBeGreaterThanOrEqual(b); expect(t.length).toBeLessThan(8); }
  });
  it("prints as many dates as fit, always the first and last", () => {
    expect(dateTicks("2027-01-04", "2027-01-10", 300).map((t) => t.text)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(dateTicks("2027-01-04", "2027-03-01", 300).map((t) => t.text)).toEqual(["4 Jan", "1 Feb", "1 Mar"]);
    expect(dateTicks("2027-01-04", "2028-03-01", 180).map((t) => t.text)).toEqual(["Jan 27", "Mar 28"]);
    expect(dateTicks("2027-01-04", "2027-01-04", 300)).toHaveLength(1);
  });
  it("snaps to the nearest day and averages a day's readings", () => {
    expect(nearest(["2027-01-01", "2027-01-10"], "2027-01-06")).toBe("2027-01-10");
    expect(daily([{ date: "2027-01-02", value: 140 }, { date: "2027-01-01", value: 120 }, { date: "2027-01-02", value: 130 }])).toEqual([{ date: "2027-01-01", value: 120 }, { date: "2027-01-02", value: 135 }]);
  });
});

describe("progress photos", () => {
  const p = (id: string, date: string, pose: Pose, at = "08"): Photo => ({ id, date, pose, path: "u/" + id + ".jpg", width: 900, height: 1200, bytes: 1, note: "", createdAt: date + "T" + at + ":00:00Z" });
  const all = [p("a", "2027-01-04", "back"), p("b", "2027-01-04", "front"), p("c", "2027-02-15", "front", "09"), p("d", "2027-02-15", "front", "10"), p("e", "2027-02-15", "other")];
  it("lists each day's in order, newest day first, and picks one a day to compare", () => {
    expect(photosByDay(all).map((d) => d.photos.map((x) => x.id))).toEqual([["c", "d", "e"], ["b", "a"]]);
    expect(ofPose(all, "front").map((x) => x.id)).toEqual(["b", "d"]);
    expect([apart("2027-01-04", "2027-02-15"), apart("2027-01-04", "2027-01-05"), apart("2027-01-04", "2027-07-04")]).toEqual(["6 weeks", "1 day", "6 months"]);
  });
  it("takes out anything about body fat, weight or a score, and keeps the rest", () => {
    expect(kindWords("Your back looks broader. You're maybe 15% body fat. Great effort: 8/10!\n\nThe light differs. You've probably lost 4 kg.")).toBe("Your back looks broader.\n\nThe light differs.");
    expect(kindWords("Body-fat looks lower.")).toBe("");
    expect(kindWords("I can't see a clear difference in 6 weeks, and that's normal.")).toBe("I can't see a clear difference in 6 weeks, and that's normal.");
  });
});
