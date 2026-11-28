// Which strokes an eraser path touches, and which a lasso encloses.
import type { BBox, StrokeGeometry, Vec } from "../engine/types";
import { distanceToSegment } from "../engine/vec";

export interface HitTarget {
  id: string;
  geom: StrokeGeometry;
  /** An image: the eraser takes it only when it passes inside this outline. */
  poly?: Vec[];
}

function segmentDistance(p: Vec, path: Vec[]): number {
  if (path.length === 1) return Math.hypot(p.x - path[0]!.x, p.y - path[0]!.y);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, distanceToSegment(p, path[i - 1]!, path[i]!));
  return best;
}

function pathBox(path: Vec[], pad: number): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of path) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

const overlaps = (a: BBox, b: BBox) => a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;

/** Strokes with any centreline point within radius + half its width of the eraser path. */
export function eraserHits(targets: HitTarget[], path: Vec[], radius: number): string[] {
  if (path.length === 0) return [];
  const box = pathBox(path, radius);
  return targets
    .filter((t) => overlaps(t.geom.bbox, box) && (t.poly ? path.some((p) => pointInPolygon(p, t.poly!)) : t.geom.points.some((p) => segmentDistance(p, path) <= radius + p.w / 2)))
    .map((t) => t.id);
}

/** Even-odd point-in-polygon test. */
export function pointInPolygon(p: Vec, poly: Vec[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!, b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function polygonArea(poly: Vec[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j]!.x * poly[i]!.y - poly[i]!.x * poly[j]!.y;
  return Math.abs(a / 2);
}

/** Strokes with at least half their centreline inside the lasso. Degenerate lassos select nothing. */
export function lassoSelect(targets: HitTarget[], poly: Vec[]): string[] {
  if (poly.length < 3 || polygonArea(poly) < 1) return [];
  const box = pathBox(poly, 0);
  return targets
    .filter((t) => {
      if (!overlaps(t.geom.bbox, box) || t.geom.points.length === 0) return false;
      const inside = t.geom.points.filter((p) => pointInPolygon(p, poly)).length;
      return inside >= t.geom.points.length / 2;
    })
    .map((t) => t.id);
}

export function selectionBounds(targets: HitTarget[], ids: string[]): BBox | null {
  const set = new Set(ids);
  let out: BBox | null = null;
  for (const t of targets) {
    if (!set.has(t.id)) continue;
    const b = t.geom.bbox;
    out = out
      ? { minX: Math.min(out.minX, b.minX), minY: Math.min(out.minY, b.minY), maxX: Math.max(out.maxX, b.maxX), maxY: Math.max(out.maxY, b.maxY) }
      : { ...b };
  }
  return out;
}
