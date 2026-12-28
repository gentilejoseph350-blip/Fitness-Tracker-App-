import type { Server } from "node:http";
export function startFakeCoach(port: number, user: { id: string; email: string }): Promise<{ state: Record<string, unknown>; server: Server }>;
