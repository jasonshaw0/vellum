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

describe("stabilise at another zoom (scale = hand / HAND_REF)", () => {
  const raw = line([0, 0], [120, 30], 160, { jitter: 1.5, seed: 4 });
  const off = (method: StabiliserMethod) => ({ method, catchUp: false });
  it("pulled string: twice the zoom is half the string, in page units", () => {
    const a = stabilise(raw, off({ kind: "pulledString", length: 4 }), 2);
    const b = stabilise(raw, off({ kind: "pulledString", length: 2 }), 1);
    expect(a).toEqual(b);
    expect(stabilise(raw, off({ kind: "pulledString", length: 4 }), 1)).toEqual(stabilise(raw, off({ kind: "pulledString", length: 4 })));
  });
  it("one euro: reacts to the speed on screen", () => {
    const m: StabiliserMethod = { kind: "oneEuro", minCutoff: 1, beta: 0.05 };
    const big = raw.map((q) => ({ ...q, x: q.x * 2, y: q.y * 2 }));
    const viaPage = stabilise(big, off(m), 1).map((q) => ({ x: q.x / 2, y: q.y / 2 }));
    const viaScale = stabilise(raw, off(m), 2);
    viaScale.forEach((q, i) => {
      expect(q.x).toBeCloseTo(viaPage[i]!.x, 9);
      expect(q.y).toBeCloseTo(viaPage[i]!.y, 9);
    });
  });
  it("spring and moving average don't depend on zoom", () => {
    for (const m of [{ kind: "spring", mass: 6, drag: 0.5 }, { kind: "gaussian", sigma: 2 }] as StabiliserMethod[]) {
      expect(stabilise(raw, off(m), 3)).toEqual(stabilise(raw, off(m), 1));
    }
  });
  it("stays finite at extreme zoom", () => {
    for (const scale of [0.2, 12, 0, -1, Number.NaN]) {
      for (const m of ALL) {
        const out = stabilise(raw, { method: m, catchUp: true }, scale);
        expect(out.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))).toBe(true);
      }
    }
  });
});
