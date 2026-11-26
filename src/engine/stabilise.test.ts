import { describe, expect, it } from "vitest";
import { stabilise, type StabiliserMethod } from "./stabilise";
import { line } from "./testing/synth";
import { dist } from "./vec";
import type { RawSample } from "./types";

const FILTERS: StabiliserMethod[] = [
  { kind: "oneEuro", minCutoff: 1, beta: 0.01 },
  { kind: "gaussian", sigma: 3 },
  { kind: "pulledString", length: 4 },
  { kind: "spring", mass: 6, drag: 0.5 },
];
const ALL: StabiliserMethod[] = [{ kind: "none" }, ...FILTERS];

const meanAbsY = (s: RawSample[]) => s.reduce((a, p) => a + Math.abs(p.y), 0) / s.length;

describe("stabilise", () => {
  it("none returns an equal copy, not the same array", () => {
    const raw = line([0, 0], [50, 0], 20, { jitter: 1, seed: 2 });
    const out = stabilise(raw, { method: { kind: "none" }, catchUp: false });
    expect(out).toEqual(raw);
    expect(out).not.toBe(raw);
  });

  for (const method of FILTERS) {
    it(`${method.kind} reduces jitter on a straight line`, () => {
      const raw = line([0, 0], [400, 0], 200, { jitter: 3, seed: 7 });
      const out = stabilise(raw, { method, catchUp: false });
      expect(meanAbsY(out)).toBeLessThan(0.6 * meanAbsY(raw));
    });
  }

  for (const method of ALL) {
    it(`${method.kind} with catchUp ends exactly on the last raw sample`, () => {
      const raw = line([0, 0], [300, 40], 120, { jitter: 2, seed: 3 });
      const out = stabilise(raw, { method, catchUp: true });
      const last = out[out.length - 1]!;
      const rawLast = raw[raw.length - 1]!;
      expect(last.x).toBeCloseTo(rawLast.x, 9);
      expect(last.y).toBeCloseTo(rawLast.y, 9);
    });

    it(`${method.kind} handles a single sample and an empty stroke`, () => {
      const one = [{ x: 5, y: 6, p: 0.4, t: 10 }];
      expect(stabilise(one, { method, catchUp: true })).toEqual(one);
      expect(stabilise([], { method, catchUp: true })).toEqual([]);
    });

    it(`${method.kind} never produces decreasing time`, () => {
      const raw = line([0, 0], [300, 0], 150, { jitter: 2, seed: 4 });
      const out = stabilise(raw, { method, catchUp: true });
      for (let i = 1; i < out.length; i++) expect(out[i]!.t).toBeGreaterThanOrEqual(out[i - 1]!.t);
    });
  }

  it("pulledString without catchUp trails the pen by the string length", () => {
    const raw = line([0, 0], [300, 0], 150);
    const out = stabilise(raw, { method: { kind: "pulledString", length: 10 }, catchUp: false });
    const d = dist(out[out.length - 1]!, raw[raw.length - 1]!);
    expect(d).toBeGreaterThan(9.9);
    expect(d).toBeLessThan(10.1);
  });
});

describe("oneEuro", () => {
  it("smooths both axes alike, so a circle stays round", () => {
    const raw: RawSample[] = [];
    for (let i = 0; i < 300; i++) {
      const a = (i / 100) * Math.PI * 2;
      raw.push({ x: 100 + 50 * Math.cos(a), y: 100 + 50 * Math.sin(a), p: 0.5, t: i * 4 });
    }
    const out = stabilise(raw, { method: { kind: "oneEuro", minCutoff: 1.2, beta: 0.02 }, catchUp: false }).slice(100);
    const radii = out.map((s) => Math.hypot(s.x - 100, s.y - 100));
    const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
    const spread = Math.max(...radii) - Math.min(...radii);
    expect(spread / mean).toBeLessThan(0.02);
  });
});

describe("spring", () => {
  it("treats drag 0 like the minimum drag, so it cannot oscillate forever", () => {
    const raw = line([0, 0], [300, 0], 150, { jitter: 1, seed: 3 });
    const zero = stabilise(raw, { method: { kind: "spring", mass: 6, drag: 0 }, catchUp: false });
    const min = stabilise(raw, { method: { kind: "spring", mass: 6, drag: 0.05 }, catchUp: false });
    expect(zero).toEqual(min);
  });
});
