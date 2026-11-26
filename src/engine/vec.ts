import type { RawSample, Vec } from "./types";

export function dist(a: Vec, b: Vec): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Running arc length: [0, d01, d01+d12, ...]. */
export function cumulativeLengths(pts: Vec[]): number[] {
  const out: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) total += dist(pts[i - 1]!, pts[i]!);
    out.push(total);
  }
  return out;
}

export function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

export function lerpSample(a: RawSample, b: RawSample, u: number): RawSample {
  return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), p: lerp(a.p, b.p, u), t: lerp(a.t, b.t, u) };
}

/** Drops points closer than `eps` to the previously kept point; the last input point always survives. */
export function dedupe<T extends Vec>(pts: T[], eps = 1e-6): T[] {
  const out: T[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (prev && dist(prev, p) < eps) out[out.length - 1] = p;
    else out.push(p);
  }
  return out;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Distance from a point to the segment a-b. */
export function distanceToSegment(pt: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const u = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2));
  return Math.hypot(pt.x - (a.x + dx * u), pt.y - (a.y + dy * u));
}
