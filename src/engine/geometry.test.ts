import { describe, expect, it } from "vitest";
import { catmullRom, resample, taper } from "./geometry";
import { hasNaN, line, wave } from "./testing/synth";
import { cumulativeLengths, dedupe, dist } from "./vec";
import type { StrokePoint } from "./types";

const withW = (s: { x: number; y: number; p: number; t: number }[], w = 4): StrokePoint[] => s.map((q) => ({ ...q, w }));

describe("catmullRom", () => {
  it("passes through every input point in order", () => {
    const input = dedupe(wave(40, { jitter: 1, seed: 5 }));
    const out = catmullRom(input, 1);
    let j = 0;
    for (const q of out) if (j < input.length && dist(q, input[j]!) < 1e-9) j++;
    expect(j).toBe(input.length);
  });
  it("collapses a dot to one point", () => {
    const a = { x: 3, y: 4, p: 0.5, t: 0 };
    expect(catmullRom([a], 1)).toHaveLength(1);
    expect(catmullRom([a, { ...a, t: 4 }, { ...a, t: 8 }], 1)).toHaveLength(1);
  });
  it("survives a pen held still mid-stroke", () => {
    const a = { x: 0, y: 0, p: 0.5, t: 0 };
    const b = { x: 10, y: 5, p: 0.5, t: 4 };
    const c = { x: 20, y: 0, p: 0.5, t: 40 };
    const out = catmullRom([a, b, { ...b, t: 8 }, { ...b, t: 12 }, c], 1);
    expect(hasNaN(out)).toBe(false);
  });
});

describe("resample", () => {
  it("spaces points evenly and keeps the ends", () => {
    const out = resample(line([0, 0], [100, 0], 7), 1);
    expect(out).toHaveLength(101);
    for (let i = 1; i < out.length; i++) expect(dist(out[i - 1]!, out[i]!)).toBeCloseTo(1, 6);
    expect(out[0]!.x).toBe(0);
    expect(out[100]!.x).toBe(100);
  });
});

describe("taper", () => {
  it("narrows both ends to 10% and leaves the middle alone", () => {
    const pts = withW(resample(line([0, 0], [100, 0], 2), 1));
    const out = taper(pts, { start: 10, end: 10 });
    const s = cumulativeLengths(out);
    expect(out[0]!.w).toBeCloseTo(0.4, 9);
    expect(out[out.length - 1]!.w).toBeCloseTo(0.4, 9);
    out.forEach((q, i) => {
      if (s[i]! >= 10 && s[i]! <= 90) expect(q.w).toBeCloseTo(4, 9);
    });
  });
  it("shrinks the taper on a short stroke instead of erasing it", () => {
    const pts = withW(resample(line([0, 0], [4, 0], 2), 1));
    const out = taper(pts, { start: 10, end: 10 });
    expect(out[2]!.w).toBeGreaterThan(2);
    for (const q of out) expect(q.w).toBeGreaterThan(0);
  });
  it("leaves a dot at full width", () => {
    const dot: StrokePoint[] = [{ x: 1, y: 1, p: 0.5, t: 0, w: 4 }];
    expect(taper(dot, { start: 10, end: 10 })[0]!.w).toBe(4);
  });
  it("zero taper changes nothing", () => {
    const pts = withW(resample(line([0, 0], [30, 0], 2), 1));
    expect(taper(pts, { start: 0, end: 0 })).toEqual(pts);
  });
});
