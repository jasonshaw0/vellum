// Regression tests from the final review: realistic taps, marker hairpins, cleanup loops.
import { describe, expect, it } from "vitest";
import { buildStroke } from "../engine/pipeline";
import { mulberry32 } from "../engine/random";
import { distanceToPolyline, hairpin } from "../engine/testing/synth";
import { resample } from "../engine/geometry";
import type { RawSample, StrokePoint } from "../engine/types";
import { BUILTINS } from "../pens/builtins";
import { applyNib, outline, type Polygon } from "./outline";

function polyArea(poly: Polygon): number {
  let a = 0;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) a += poly[2 * j]! * poly[2 * i + 1]! - poly[2 * i]! * poly[2 * j + 1]!;
  return Math.abs(a / 2);
}

function inside(poly: Polygon, x: number, y: number): boolean {
  let hit = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[2 * i]!, yi = poly[2 * i + 1]!, xj = poly[2 * j]!, yj = poly[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function tap(jitter: number, seed = 1): RawSample[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: 6 }, (_, i) => ({ x: 50 + (rnd() - 0.5) * 2 * jitter, y: 50 + (rnd() - 0.5) * 2 * jitter, p: 0.4, t: i * 4 }));
}

describe("a real tap (tiny jitter) draws a full dot", () => {
  for (const pen of BUILTINS) {
    it(pen.name, () => {
      const g = buildStroke(tap(0.05), pen, { final: true });
      const exact = buildStroke([{ x: 50, y: 50, p: 0.4, t: 0 }], pen, { final: true });
      const pts = pen.renderer === "nib" ? applyNib(g.points, pen.nib) : g.points;
      const cap = pen.renderer === "marker" ? "flat" : "round";
      const area = outline(pts, cap).reduce((a, p) => a + polyArea(p), 0);
      const exactArea = outline(exact.points, cap).reduce((a, p) => a + polyArea(p), 0);
      expect(area).toBeGreaterThan(0.5 * exactArea);
    });
  }
});

describe("flat-cap pens do not notch at reversals", () => {
  it("a marker hairpin covers a disc around the turn", () => {
    const w = 9;
    const pts: StrokePoint[] = resample(hairpin(100), 1).map((q) => ({ ...q, w }));
    const polys = outline(pts, "flat");
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = 100 + Math.cos(a) * 0.4 * w, y = 0.5 + Math.sin(a) * 0.4 * w;
      expect(polys.some((poly) => inside(poly, x, y))).toBe(true);
    }
  });
});

describe("tidy-on-lift stays on the drawn path", () => {
  it("does not loop at a tight U-turn", () => {
    const raw: RawSample[] = [];
    let t = 0;
    for (let x = 50; x <= 100; x += 1) raw.push({ x, y: 100, p: 0.5, t: (t += 4) });
    for (let k = 1; k < 20; k++) {
      const a = -Math.PI / 2 + (k / 20) * Math.PI;
      raw.push({ x: 100 + 4 * Math.cos(a), y: 104 + 4 * Math.sin(a), p: 0.5, t: (t += 4) });
    }
    for (let x = 100; x >= 50; x -= 1) raw.push({ x, y: 108, p: 0.5, t: (t += 4) });
    const pen = BUILTINS.find((b) => b.name === "Highlighter")!;
    const g = buildStroke(raw, pen, { final: true });
    const tolerance = pen.cleanup.strength * pen.size * 2 * 1.5;
    for (const p of g.points) expect(distanceToPolyline(p, raw)).toBeLessThan(tolerance);
  });
});
