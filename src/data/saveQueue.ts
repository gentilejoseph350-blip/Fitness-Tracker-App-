/* saveQueue.ts — the save system behind the "saving / saved / failed" indicator.

   Rules it guarantees:
   - "saved" only ever appears after the database has confirmed a write (the job's
     promise resolved). A pending or in-flight change always shows "saving".
   - A failed save is never dropped. It stays "failed" (with its reason) until a retry
     succeeds. What you typed stays in memory and on screen meanwhile.
   - Each thing being saved has a key (e.g. one set). Saving the same key again while it is
     already queued just waits for that save; if it is mid-flight, it runs once more
     afterwards, so the LATEST value always ends up in the database.
   - Jobs run one at a time, in order, so e.g. a workout is written before its sets.

   A job is "push the current value of X to the database". It reads the value when it
   runs (not when it was queued), so retrying always sends what is on screen now. */

export type SaveState = "pending" | "saving" | "saved" | "failed";
export interface KeyStatus { state: SaveState; label: string; error?: string; at: number }
export type Job = () => Promise<void>;
export type Overall = "idle" | "saving" | "saved" | "failed";

export class SaveQueue {
  private jobs = new Map<string, { label: string; run: Job }>();
  private status = new Map<string, KeyStatus>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private queue: string[] = [];
  private inFlight: string | null = null;
  private again = new Set<string>();
  private running = false;
  private listeners = new Set<() => void>();
  lastConfirmedAt: number | null = null;

  constructor(
    private now: () => number = () => Date.now(),
    private describe: (e: unknown) => string = (e) => (e instanceof Error ? e.message : String(e)),
  ) {}

  subscribe(fn: () => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private emit() { this.listeners.forEach((l) => l()); }

  private set(key: string, state: SaveState, error?: string) {
    const job = this.jobs.get(key);
    this.status.set(key, { state, label: job ? job.label : key, error, at: this.now() });
    this.emit();
  }

  /** Queue a save. `delayMs` coalesces fast typing; it still shows "saving" at once. */
  save(key: string, label: string, run: Job, delayMs = 0): void {
    this.jobs.set(key, { label, run });
    this.set(key, "pending");
    const t = this.timers.get(key);
    if (t) clearTimeout(t);
    this.timers.delete(key);
    if (delayMs > 0) this.timers.set(key, setTimeout(() => { this.timers.delete(key); this.enqueue(key); }, delayMs));
    else this.enqueue(key);
  }

  private enqueue(key: string) {
    if (this.inFlight === key) { this.again.add(key); return; }
    if (!this.queue.includes(key)) this.queue.push(key);
    void this.pump();
  }

  private async pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length) {
        const key = this.queue.shift() as string;
        const job = this.jobs.get(key);
        if (!job) continue;
        this.inFlight = key;
        this.set(key, "saving");
        let error: string | null = null;
        try { await job.run(); } catch (e) { error = this.describe(e); }
        this.inFlight = null;
        if (this.again.has(key)) {
          // Changed again while saving — the newest value still has to go up.
          this.again.delete(key);
          this.queue.push(key);
          this.set(key, "pending");
        } else if (error != null) {
          this.set(key, "failed", error);
        } else {
          this.lastConfirmedAt = this.now();
          this.set(key, "saved");
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** Send everything that is waiting on a typing pause right now (e.g. app going to background). */
  flush(): void {
    for (const [key, t] of this.timers) { clearTimeout(t); this.timers.delete(key); this.enqueue(key); }
  }

  /** Retry every failed save, in the order they were first made. */
  retryFailed(): void {
    for (const [key, s] of this.status) if (s.state === "failed") { this.set(key, "pending"); this.enqueue(key); }
  }

  keyState(key: string): KeyStatus | undefined { return this.status.get(key); }
  failed(): { key: string; status: KeyStatus }[] {
    const out: { key: string; status: KeyStatus }[] = [];
    for (const [key, status] of this.status) if (status.state === "failed") out.push({ key, status });
    return out;
  }
  /** Changes not yet confirmed by the database (waiting, saving or failed). */
  unsavedCount(): number {
    let n = 0;
    for (const s of this.status.values()) if (s.state !== "saved") n++;
    return n;
  }
  overall(): Overall {
    let saving = false;
    for (const s of this.status.values()) {
      if (s.state === "failed") return "failed";
      if (s.state === "pending" || s.state === "saving") saving = true;
    }
    if (saving) return "saving";
    return this.lastConfirmedAt ? "saved" : "idle";
  }
  /** Forget everything (sign-out). Callers must check unsavedCount() first. */
  clear(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear(); this.jobs.clear(); this.status.clear(); this.queue = []; this.again.clear();
    this.lastConfirmedAt = null; this.emit();
  }
}
