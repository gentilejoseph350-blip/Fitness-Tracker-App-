/* The how-to pictures and tips: every exercise the app knows has one, and they're drawable. */
import { describe, expect, test } from "vitest";
import { KNOWN, standIns } from "../src/lib/exercises";
import { frame, HOWTO, marks, swimHow } from "../src/lib/howto";
import type { PlanItem } from "../src/lib/plan";

const item = (name: string, unit: PlanItem["unit"] = "reps") => ({ name, alts: [], unit });

describe("how to do it", () => {
  test("every exercise the app knows has a picture and two or three tips", () => {
    for (const k of KNOWN) {
      const how = HOWTO[k.how];
      expect(how, k.name + " → " + k.how).toBeTruthy();
      expect(how.tips.length, k.name).toBeGreaterThanOrEqual(2); expect(how.tips.length, k.name).toBeLessThanOrEqual(3);
      for (const t of how.tips) { expect(t, k.name).toMatch(/^[A-Z].*\.$/); expect(t.length, t).toBeLessThanOrEqual(130); expect(t, "no dashes").not.toMatch(/—/); }
    }
  });
  test("both pictures draw, light up what's working, and fit inside their frame", () => {
    for (const k of KNOWN) {
      const how = HOWTO[k.how], [left, top, width, height] = frame(how);
      expect([left, top, width, height].every(Number.isFinite), k.how).toBe(true); expect(width).toBeGreaterThan(40); expect(height).toBeGreaterThan(20);
      for (const pose of [how.a, how.b]) {
        if (!pose) continue;
        const all = marks(pose, how, k.main);
        expect(all.length, k.how).toBeGreaterThan(5); expect(all.map((m) => m.d).join(" "), k.how).not.toMatch(/NaN|undefined|Infinity/);
      }
      expect(marks(how.a, how, k.main).some((m) => m.tone === "work"), k.name + " shows what's working").toBe(true);
    }
  });
  test("swimming drills are recognised by what they're called", () => {
    for (const [drill, id] of [["Bobs", "bobs"], ["Push and glide", "glide"], ["Back float", "backfloat"], ["Catch-up drill", "catchup"], ["Side kick", "sidekick"]] as const) { const got = swimHow(drill); expect(got, drill).toBeTruthy(); expect(HOWTO[got!], drill + " " + id).toBeTruthy(); }
    expect(swimHow("Mystery machine")).toBeNull();
  });
});

describe("what could stand in", () => {
  test("the usual picks come first, nothing exotic, and never the thing itself", () => {
    const names = (n: string, unit?: PlanItem["unit"]) => standIns(item(n, unit)).map((x) => x.name);
    expect(names("Bench press").slice(0, 2)).toEqual(["Machine chest press", "Dumbbell bench press"]);
    expect(names("Leg curl")[0]).toBe("Seated leg curl");
    expect(names("Overhead press")[0]).toBe("Machine shoulder press");
    for (const k of KNOWN) { const got = names(k.name, k.unit); expect(got, k.name).not.toContain(k.name); expect(got.length, k.name).toBeLessThanOrEqual(6); expect(new Set(got).size).toBe(got.length); }
  });
});
