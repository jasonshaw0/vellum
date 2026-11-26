import { describe, expect, it } from "vitest";
import { cleanup, fitCurves, rdp, type Bezier } from "./cleanup";
import { distanceToPolyline, line, wave } from "./testing/synth";
import type { RawSample } from "./types";

function sampleBezier(b: Bezier, n = 200) {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, v = 1 - u;
    out.push({
      x: v * v * v * b.p0.x + 3 * v * v * u * b.p1.x + 3 * v * u * u * b.p2.x + u * u * u * b.p3.x,
      y: v * v * v * b.p0.y + 3 * v * v * u * b.p1.y + 3 * v * u * u * b.p2.y + u * u * u * b.p3.y,
    });
  }
  return out;
}

describe("rdp", () => {
  it("reduces a slightly jittered straight line to its two ends", () => {
    expect(rdp(line([0, 0], [200, 0], 80, { jitter: 0.5, seed: 9 }), 1)).toHaveLength(2);
  });
});

describe("fitCurves", () => {
  it("fits a quarter circle with one or two cubics", () => {
    const pts = Array.from({ length: 100 }, (_, i) => {
      const a = (i / 99) * (Math.PI / 2);
      return { x: 100 * Math.cos(a), y: 100 * Math.sin(a) };
    });
    const curves = fitCurves(pts, 1);
    expect(curves.length).toBeGreaterThanOrEqual(1);
    expect(curves.length).toBeLessThanOrEqual(2);
    const dense = curves.flatMap((c) => sampleBezier(c));
    for (const p of pts) expect(distanceToPolyline(p, dense)).toBeLessThan(1.5);
  });
});

describe("cleanup", () => {
  const raw = wave(300, { jitter: 1, seed: 11 });

  it("strength 0 is the identity", () => {
    expect(cleanup(raw, 0, 3)).toEqual(raw);
  });

  it("keeps the endpoints and keeps p and t within the input range", () => {
    const out = cleanup(raw, 0.8, 3);
    expect(out[0]!.x).toBeCloseTo(raw[0]!.x, 6);
    expect(out[0]!.y).toBeCloseTo(raw[0]!.y, 6);
    expect(out[out.length - 1]!.x).toBeCloseTo(raw[raw.length - 1]!.x, 6);
    expect(out[out.length - 1]!.y).toBeCloseTo(raw[raw.length - 1]!.y, 6);
    const ps = raw.map((s) => s.p), ts = raw.map((s) => s.t);
    for (const s of out) {
      expect(s.p).toBeGreaterThanOrEqual(Math.min(...ps) - 1e-9);
      expect(s.p).toBeLessThanOrEqual(Math.max(...ps) + 1e-9);
      expect(s.t).toBeGreaterThanOrEqual(Math.min(...ts) - 1e-9);
      expect(s.t).toBeLessThanOrEqual(Math.max(...ts) + 1e-9);
    }
  });

  it("leaves one- and two-sample strokes alone", () => {
    const one = raw.slice(0, 1), two = raw.slice(0, 2);
    expect(cleanup(one, 1, 3)).toEqual(one);
    expect(cleanup(two, 1, 3)).toEqual(two);
  });
});

function uTurn(r: number): RawSample[] {
  const raw: RawSample[] = [];
  let t = 0;
  for (let x = 100; x <= 150; x += 1) raw.push({ x, y: 100, p: 0.5, t: (t += 4) });
  for (let k = 1; k < 20; k++) {
    const a = -Math.PI / 2 + (k / 20) * Math.PI;
    raw.push({ x: 150 + r * Math.cos(a), y: 100 + r + r * Math.sin(a), p: 0.5, t: (t += 4) });
  }
  for (let x = 150; x >= 100; x -= 1) raw.push({ x, y: 100 + 2 * r, p: 0.5, t: (t += 4) });
  return raw;
}

describe("cleanup at hairpin turns", () => {
  it("fitCurves never returns crossed handles", () => {
    for (const r of [1.5, 4]) {
      for (const c of fitCurves(rdp(uTurn(r), 2.25), 9)) {
        const cx = c.p3.x - c.p0.x, cy = c.p3.y - c.p0.y;
        const len2 = cx * cx + cy * cy;
        if (len2 < 1e-9) continue;
        const proj = (p: { x: number; y: number }) => ((p.x - c.p0.x) * cx + (p.y - c.p0.y) * cy) / len2;
        expect(proj(c.p1)).toBeLessThanOrEqual(proj(c.p2) + 1e-9);
      }
    }
  });
});
