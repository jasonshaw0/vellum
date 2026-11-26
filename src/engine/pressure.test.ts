import { describe, expect, it } from "vitest";
import { LINEAR, applyCurve, computeWidths, smoothPressure, type PressureConfig } from "./pressure";
import { line } from "./testing/synth";

const cfg = (o: Partial<PressureConfig> = {}): PressureConfig => ({ curve: LINEAR, smoothing: 0, minWidthRatio: 0, speedInfluence: 0, ...o });
const avgW = (pts: { w: number }[]) => pts.reduce((a, p) => a + p.w, 0) / pts.length;

describe("applyCurve", () => {
  it("LINEAR is the identity", () => {
    for (const x of [0, 0.25, 0.5, 1]) expect(applyCurve(x, LINEAR)).toBeCloseTo(x, 3);
  });
  it("a steep curve boosts light pressure", () => {
    expect(applyCurve(0.5, [0, 1, 0, 1])).toBeGreaterThan(0.8);
  });
  it("is non-decreasing", () => {
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = applyCurve(i / 100, [0.6, 0, 0.8, 1]);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = v;
    }
  });
});

describe("computeWidths", () => {
  it("full pressure on a slow line gives exactly the pen size", () => {
    const pts = computeWidths(line([0, 0], [50, 0], 30, { p: 1, dtMs: 20 }), 3, cfg());
    for (const p of pts) expect(p.w).toBe(3);
  });
  it("zero pressure never gives zero width", () => {
    const raw = line([0, 0], [50, 0], 10, { p: 0, dtMs: 20 });
    for (const p of computeWidths(raw, 4, cfg({ minWidthRatio: 0 }))) expect(p.w).toBeCloseTo(0.05 * 4, 9);
    for (const p of computeWidths(raw, 4, cfg({ minWidthRatio: 0.5 }))) expect(p.w).toBeCloseTo(0.5 * 4, 9);
  });
  it("speedInfluence thins (positive) or thickens (negative) fast strokes", () => {
    const fast = line([0, 0], [400, 0], 100, { p: 0.5, dtMs: 0.5 });
    const slow = line([0, 0], [400, 0], 100, { p: 0.5, dtMs: 20 });
    expect(avgW(computeWidths(fast, 4, cfg({ speedInfluence: 1 })))).toBeLessThan(avgW(computeWidths(slow, 4, cfg({ speedInfluence: 1 }))));
    expect(avgW(computeWidths(fast, 4, cfg({ speedInfluence: -1 })))).toBeGreaterThan(avgW(computeWidths(slow, 4, cfg({ speedInfluence: -1 }))));
  });
});

describe("smoothPressure", () => {
  it("amount 0 is the identity", () => {
    const s = line([0, 0], [10, 0], 5, { p: (u) => u });
    expect(smoothPressure(s, 0)).toEqual(s);
  });
  it("evens out flickering pressure", () => {
    const s = line([0, 0], [100, 0], 40, { p: (u) => (Math.round(u * 39) % 2 === 0 ? 0 : 1) });
    const ps = smoothPressure(s, 0.8).slice(10).map((q) => q.p);
    expect(Math.max(...ps) - Math.min(...ps)).toBeLessThan(0.5);
  });
});

describe("computeWidths speed", () => {
  it("responds to speeds well above SPEED_REF on densely resampled points", () => {
    // 1-unit spacing at 8 units/ms, like the pipeline's resampled centreline.
    const fast = line([0, 0], [400, 0], 401, { p: 0.5, dtMs: 0.125 });
    const ws = computeWidths(fast, 4, cfg({ minWidthRatio: 1, speedInfluence: 1 })).slice(50).map((q) => q.w);
    expect(Math.max(...ws)).toBeLessThan(0.3 * 4);
  });

  it("ignores points that share a timestamp (catch-up tail)", () => {
    const slow = line([0, 0], [50, 0], 51, { p: 0.5, dtMs: 20 });
    const last = slow[slow.length - 1]!;
    const tail = Array.from({ length: 10 }, (_, i) => ({ ...last, x: last.x + i + 1 }));
    const ws = computeWidths([...slow, ...tail], 4, cfg({ minWidthRatio: 1, speedInfluence: 1 }));
    const before = ws[50]!.w;
    for (const q of ws.slice(51)) expect(q.w).toBeGreaterThan(before - 1e-9);
  });
});
