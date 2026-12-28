import type { Plan } from "../../src/lib/plan";
export type GarminDaySent = Record<string, Record<string, unknown>>;
export function exampleData(userId: string, today: string, options?: { weeks?: number; watch?: boolean; food?: boolean; missed?: boolean }): {
  plan: Plan; start: string; rows: Record<string, Record<string, unknown>[]>; days: Map<string, GarminDaySent>; activities: Record<string, unknown>[];
};
