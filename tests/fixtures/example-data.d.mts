import type { Plan } from "../../src/lib/plan";
import type { FakeDay } from "../e2e/fake-garmin.mjs";
export type GarminDaySent = FakeDay;
export function exampleData(userId: string, today: string, options?: { weeks?: number; watch?: boolean; food?: boolean; missed?: boolean }): {
  plan: Plan; start: string; rows: Record<string, Record<string, unknown>[]>; days: Map<string, GarminDaySent>; activities: Record<string, unknown>[];
};
