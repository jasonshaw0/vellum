import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver } from "./autosave";
import { save } from "./storage";

describe("createAutosaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("writes once after the delay", async () => {
    const write = vi.fn(async () => true);
    const a = createAutosaver(write, 500);
    a.schedule();
    a.schedule();
    await vi.advanceTimersByTimeAsync(499);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("flush writes a pending change immediately, and nothing when idle", async () => {
    const write = vi.fn(async () => true);
    const a = createAutosaver(write, 500);
    expect(await a.flush()).toBe(true);
    expect(write).not.toHaveBeenCalled();
    a.schedule();
    expect(await a.flush()).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("reports a failed write and keeps retrying until it succeeds", async () => {
    let ok = false;
    const write = vi.fn(async () => ok);
    const statuses: boolean[] = [];
    const a = createAutosaver(write, 500, (saved) => statuses.push(saved));
    a.schedule();
    await vi.advanceTimersByTimeAsync(500);
    expect(statuses).toEqual([false]);
    ok = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(statuses).toEqual([false, true]);
  });

  it("flush during an in-flight write waits, then writes the newer change", async () => {
    let release!: () => void;
    const written: number[] = [];
    let n = 0;
    const write = vi.fn(async () => {
      const mine = ++n;
      if (mine === 1) await new Promise<void>((r) => (release = r));
      written.push(mine);
      return true;
    });
    const a = createAutosaver(write, 500);
    a.schedule();
    await vi.advanceTimersByTimeAsync(500); // first write starts and blocks
    a.schedule(); // a change during the write
    const done = a.flush();
    release();
    expect(await done).toBe(true);
    expect(written).toEqual([1, 2]);
  });

  it("flush resolves false while the write keeps failing", async () => {
    const a = createAutosaver(async () => false, 500);
    a.schedule();
    expect(await a.flush()).toBe(false);
    a.dispose();
  });
});

describe("save", () => {
  it("returns false when storage refuses the write", () => {
    const original = globalThis.localStorage;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { setItem: () => { throw new Error("QuotaExceededError"); }, getItem: () => null },
    });
    try {
      expect(save("k", "v")).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: original });
    }
  });
});
