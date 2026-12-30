import type { Server } from "node:http";
export const GARMIN_KEY: string;
export interface FakeDay { summary?: Record<string, unknown>; sleep?: Record<string, unknown>; hrv?: Record<string, unknown>; vo2?: number }
export interface FakeGarmin { days: Map<string, FakeDay>; activities: Record<string, unknown>[]; passes: number; asked: string[]; tokenStatus: number; passHours: number; down: string[]; refusePass: boolean }
export function startFakeGarmin(port: number): Promise<{ state: FakeGarmin; server: Server }>;
export function garminDay(i: number, more?: { sleepHours?: number; rest?: number; hrv?: number; steps?: number; worn?: boolean; hours?: number; vo2?: number }): FakeDay;
export function garminActivity(id: number, date: string, time: string, typeKey: string, minutes: number, more?: Record<string, unknown>): Record<string, unknown>;
