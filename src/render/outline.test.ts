import { describe, expect, it } from "vitest";
import { applyNib, outline, type Polygon } from "./outline";
import { hairpin, line } from "../engine/testing/synth";
import { resample } from "../engine/geometry";
import type { StrokePoint } from "../engine/types";

const withW = (s: { x: number; y: number; p: number; t: number }[], w: number): StrokePoint[] => s.map((q) => ({ ...q, w }));
const straight = (w = 4) => withW(resample(line([0, 0], [100, 0], 2), 1), w);

function inside(poly: Polygon, x: number, y: number): boolean {
  let hit = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[2 * i]!, yi = poly[2 * i + 1]!, xj = poly[2 * j]!, yj = poly[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function bbox(poly: Polygon) {
  const xs = poly.filter((_, i) => i % 2 === 0), ys = poly.filter((_, i) => i % 2 === 1);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

describe("outline", () => {
  it("round caps extend half a width past each end", () => {
    const polys = outline(straight(), "round");
    expect(polys).toHaveLength(1);
    const b = bbox(polys[0]!);
    expect(b.minX).toBeCloseTo(-2, 6);
    expect(b.maxX).toBeCloseTo(102, 6);
    expect(b.minY).toBeCloseTo(-2, 6);
    expect(b.maxY).toBeCloseTo(2, 6);
  });

  it("flat caps stop at the ends", () => {
    const b = bbox(outline(straight(), "flat")[0]!);
    expect(b.minX).toBeCloseTo(0, 6);
    expect(b.maxX).toBeCloseTo(100, 6);
  });

  it("draws a dot as a 16-sided circle", () => {
    const polys = outline([{ x: 5, y: 5, p: 0.5, t: 0, w: 4 }], "round");
    expect(polys).toHaveLength(1);
    expect(polys[0]).toHaveLength(32);
    expect(inside(polys[0]!, 5, 5)).toBe(true);
  });

  it("survives the pen resting mid-stroke", () => {
    const pts = straight();
    const mid = pts[50]!;
    pts.splice(50, 0, { ...mid }, { ...mid }, { ...mid }, { ...mid }, { ...mid });
    const polys = outline(pts, "round");
    for (const poly of polys) {
      for (const v of poly) expect(Number.isFinite(v)).toBe(true);
      const b = bbox(poly);
      expect(b.minY).toBeGreaterThanOrEqual(-4);
      expect(b.maxY).toBeLessThanOrEqual(4);
    }
  });

  it("covers the whole centreline through a hairpin turn", () => {
    const pts = withW(resample(hairpin(100), 1), 3);
    const polys = outline(pts, "round");
    expect(polys.length).toBeGreaterThanOrEqual(2);
    for (const p of pts) expect(polys.some((poly) => inside(poly, p.x, p.y))).toBe(true);
  });
});

describe("applyNib", () => {
  it("is thin along the nib angle and full width across it", () => {
    const horiz = applyNib(straight(4), { angle: 0, ratio: 0.2 });
    expect(horiz[50]!.w).toBeCloseTo(0.8, 6);
    const vert = applyNib(withW(resample(line([0, 0], [0, 100], 2), 1), 4), { angle: 0, ratio: 0.2 });
    expect(vert[50]!.w).toBeCloseTo(4, 6);
  });
});
