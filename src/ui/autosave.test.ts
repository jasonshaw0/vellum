import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver } from "./autosave";
import { save } from "./storage";

describe("createAutosaver", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("writes once after the delay", () => {
    const write = vi.fn(() => true);
    const a = createAutosaver(write, 500);
    a.schedule();
    a.schedule();
    vi.advanceTimersByTime(499);
    expect(write).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("flush writes a pending change immediately, and nothing when idle", () => {
    const write = vi.fn(() => true);
    const a = createAutosaver(write, 500);
    a.flush();
    expect(write).not.toHaveBeenCalled();
    a.schedule();
    a.flush();
    expect(write).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("reports a failed write and keeps retrying until it succeeds", () => {
    let ok = false;
    const write = vi.fn(() => ok);
    const statuses: boolean[] = [];
    const a = createAutosaver(write, 500, (saved) => statuses.push(saved));
    a.schedule();
    vi.advanceTimersByTime(500);
    expect(statuses).toEqual([false]);
    ok = true;
    vi.advanceTimersByTime(5000);
    expect(statuses).toEqual([false, true]);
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
