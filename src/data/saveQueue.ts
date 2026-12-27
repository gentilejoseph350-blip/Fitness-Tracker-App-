/* saveQueue.ts — the save system behind the "saving / saved / waiting / failed" indicator.

   Rules it guarantees:
   - "saved" only ever appears after the database has confirmed a write (the job's
     promise resolved). A pending or in-flight change always shows "saving".
   - No connection = "waiting": it is tried again by itself when there's signal. The jobs
     behind it wait too, so they always go up in the order you made them.
   - Any other failure is "failed", with its reason, until a retry succeeds. Neither kind
     is ever dropped.
   - Each thing being saved has a key (e.g. one set). Saving the same key again while it is
     already queued just waits for that save; if it is mid-flight, it runs once more
     afterwards, so the LATEST value always ends up in the database.
   - Jobs run one at a time, in order, so e.g. a workout is written before its sets.

   A job is "make the database match X". It reads the value when it runs (not when it was
   queued), so retrying always sends what is on screen now. */

export type SaveState = "pending" | "saving" | "waiting" | "saved" | "failed";
export interface KeyStatus { state: SaveState; label: string; error?: string; at: number }
export type Job = () => Promise<void>;
export type Overall = "idle" | "saving" | "waiting" | "saved" | "failed";

export class SaveQueue {
  private jobs = new Map<string, { label: string; run: Job }>();
  private status = new Map<string, KeyStatus>();   // in the order things became unsaved
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private queue: string[] = [];
  private inFlight: string | null = null;
  private again = new Set<string>();
  private running = false;
  private listeners = new Set<() => void>();
  lastConfirmedAt: number | null = null;
  /** Called once a key's latest value is confirmed. */
  onSaved: (key: string) => void = () => {};

  constructor(
    private now: () => number = () => Date.now(),
    private describe: (e: unknown) => string = (e) => (e instanceof Error ? e.message : String(e)),
    private noConnection: (e: unknown) => boolean = () => false,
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
    if (this.status.get(key)?.state === "saved") this.status.delete(key); // goes to the back of the line
    this.set(key, "pending");
    this.stopTimer(key);
    if (delayMs > 0) this.timers.set(key, setTimeout(() => { this.timers.delete(key); this.enqueue(key); }, delayMs));
    else this.enqueue(key);
  }
  /** Forget a save that no longer makes sense (its session was deleted). */
  drop(key: string): void {
    this.stopTimer(key);
    this.jobs.delete(key); this.status.delete(key); this.again.delete(key);
    this.queue = this.queue.filter((k) => k !== key);
    this.emit();
  }
  private stopTimer(key: string) { const t = this.timers.get(key); if (t) clearTimeout(t); this.timers.delete(key); }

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
        // Something that was waiting keeps saying so while it's tried again.
        if (this.status.get(key)?.state !== "waiting") this.set(key, "saving");
        let failure: { e: unknown } | null = null;
        try { await job.run(); } catch (e) { failure = { e }; }
        this.inFlight = null;
        const changed = this.again.delete(key);
        if (!this.jobs.has(key)) continue; // dropped while it was being sent
        if (failure && this.noConnection(failure.e)) {
          // No point trying the rest: they all wait, in order.
          const rest = this.queue; this.queue = [];
          for (const k of [key, ...rest]) this.set(k, "waiting");
        } else if (changed) {
          // Changed again while saving — the newest value still has to go up.
          this.queue.push(key);
          this.set(key, "pending");
        } else if (failure) {
          this.set(key, "failed", this.describe(failure.e));
        } else {
          this.lastConfirmedAt = this.now();
          this.onSaved(key);
          this.set(key, "saved");
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** Send everything that is waiting on a typing pause right now (e.g. app going to background). */
  flush(): void {
    for (const key of [...this.timers.keys()]) { this.stopTimer(key); this.enqueue(key); }
  }
  /** Try everything that's waiting for signal again, in the order it was made. */
  resume(): void {
    for (const [key, s] of [...this.status]) if (s.state === "waiting" && key !== this.inFlight) this.enqueue(key);
  }
  /** Retry every failed save, in the order they were first made. */
  retryFailed(): void {
    for (const [key, s] of [...this.status]) if (s.state === "failed") { this.set(key, "pending"); this.enqueue(key); }
  }

  keys(): string[] { return [...this.status.keys()]; }
  unsaved(): string[] { return [...this.status].filter(([, s]) => s.state !== "saved").map(([k]) => k); }
  keyState(key: string): KeyStatus | undefined { return this.status.get(key); }
  private withState(state: SaveState): { key: string; status: KeyStatus }[] {
    return Array.from(this.status, ([key, status]) => ({ key, status })).filter((x) => x.status.state === state);
  }
  failed() { return this.withState("failed"); }
  waiting() { return this.withState("waiting"); }
  /** Is anything being sent, or about to be? (Waiting for signal doesn't count.) */
  busy(): boolean { return this.running || this.timers.size > 0 || this.queue.length > 0; }
  /** Changes not yet confirmed by the database (queued, saving, waiting or failed). */
  unsavedCount(): number {
    return this.unsaved().length;
  }
  overall(): Overall {
    const seen = new Set(Array.from(this.status.values(), (s) => s.state));
    if (seen.has("failed")) return "failed";
    if (seen.has("waiting")) return "waiting";
    if (seen.has("pending") || seen.has("saving")) return "saving";
    return this.lastConfirmedAt ? "saved" : "idle";
  }
  /** Forget everything (sign-out). */
  clear(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear(); this.jobs.clear(); this.status.clear(); this.queue = []; this.again.clear();
    this.lastConfirmedAt = null; this.emit();
  }
}
