/* The save system's promises, tested without a browser or database. */
import { describe, it, expect } from "vitest";
import { SaveQueue } from "../src/data/saveQueue";

const tick = () => new Promise((r) => setTimeout(r, 0));
function deferred() { let resolve!: () => void, reject!: (e: Error) => void; const p = new Promise<void>((a, b) => { resolve = a; reject = b; }); return { p, resolve, reject }; }

describe("SaveQueue", () => {
  it("says 'saving' until the database confirms, then 'saved'", async () => {
    const q = new SaveQueue();
    const d = deferred();
    q.save("a", "A", () => d.p);
    expect(q.overall()).toBe("saving");
    await tick();
    expect(q.overall()).toBe("saving");
    d.resolve(); await tick();
    expect(q.overall()).toBe("saved");
    expect(q.unsavedCount()).toBe(0);
  });

  it("a failure stays failed (never silently dropped) until a retry succeeds", async () => {
    const q = new SaveQueue();
    let fail = true;
    q.save("a", "A", async () => { if (fail) throw new Error("offline"); });
    await tick(); await tick();
    expect(q.overall()).toBe("failed");
    expect(q.failed()[0].status.error).toBe("offline");
    // other saves succeeding doesn't hide the failure
    q.save("b", "B", async () => {}); await tick(); await tick();
    expect(q.overall()).toBe("failed");
    fail = false; q.retryFailed(); await tick(); await tick();
    expect(q.overall()).toBe("saved");
    expect(q.failed()).toHaveLength(0);
  });

  it("a change made while saving is sent again afterwards (latest value wins)", async () => {
    const q = new SaveQueue();
    let value = 1; const sent: number[] = [];
    const first = deferred();
    let calls = 0;
    const job = async () => { calls++; const v = value; if (calls === 1) await first.p; sent.push(v); };
    q.save("k", "K", job); await tick();
    value = 2; q.save("k", "K", job);     // edited mid-flight
    first.resolve(); await tick(); await tick(); await tick();
    expect(sent).toEqual([1, 2]);
    expect(q.overall()).toBe("saved");
  });

  it("repeated edits while queued are coalesced into one save", async () => {
    const q = new SaveQueue();
    const block = deferred(); let runs = 0;
    q.save("x", "X", () => block.p); await tick();      // occupy the queue
    for (let i = 0; i < 5; i++) q.save("k", "K", async () => { runs++; });
    block.resolve(); await tick(); await tick(); await tick();
    expect(runs).toBe(1);
  });

  it("typing delay still shows 'saving' immediately and flush() sends it now", async () => {
    const q = new SaveQueue(); let ran = false;
    q.save("k", "K", async () => { ran = true; }, 10000);
    expect(q.overall()).toBe("saving");
    q.flush(); await tick(); await tick();
    expect(ran).toBe(true);
    expect(q.overall()).toBe("saved");
  });

  it("jobs run one at a time in order (a workout is written before its sets)", async () => {
    const q = new SaveQueue(); const order: string[] = [];
    q.save("w", "W", async () => { await tick(); order.push("workout"); });
    q.save("s", "S", async () => { order.push("set"); });
    await new Promise((r) => setTimeout(r, 20));
    expect(order).toEqual(["workout", "set"]);
  });
});
