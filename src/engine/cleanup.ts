// Optional tidy-up when the pen lifts: drop jitter-level detail (RDP), then fit
// smooth cubic Beziers (Schneider, "An Algorithm for Automatically Fitting
// Digitized Curves", Graphics Gems 1990) and sample them back into points.
import { RESAMPLE_SPACING } from "./constants";
import type { RawSample, Vec } from "./types";
import { cumulativeLengths, dedupe, dist, lerpSample } from "./vec";

export interface Bezier {
  p0: Vec;
  p1: Vec;
  p2: Vec;
  p3: Vec;
}

// ---------- Ramer-Douglas-Peucker ----------

export function rdp(pts: RawSample[], epsilon: number): RawSample[] {
  if (pts.length <= 2) return pts.map((s) => ({ ...s }));
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let best = -1;
    let bestD = 0;
    for (let i = a + 1; i < b; i++) {
      const d = pointLineDistance(pts[i]!, pts[a]!, pts[b]!);
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0 && bestD > epsilon) {
      keep[best] = 1;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]).map((s) => ({ ...s }));
}

function pointLineDistance(p: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return dist(p, a);
  return Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / len;
}

// ---------- Schneider curve fitting ----------

const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k });
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
const normalize = (a: Vec): Vec => {
  const l = Math.hypot(a.x, a.y);
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};

export function bezierAt(b: Bezier, u: number): Vec {
  const v = 1 - u;
  return {
    x: v * v * v * b.p0.x + 3 * v * v * u * b.p1.x + 3 * v * u * u * b.p2.x + u * u * u * b.p3.x,
    y: v * v * v * b.p0.y + 3 * v * v * u * b.p1.y + 3 * v * u * u * b.p2.y + u * u * u * b.p3.y,
  };
}

export function fitCurves(input: Vec[], maxError: number): Bezier[] {
  const pts = dedupe(input);
  if (pts.length < 2) return [];
  const n = pts.length;
  const tHat1 = normalize(sub(pts[1]!, pts[0]!));
  const tHat2 = normalize(sub(pts[n - 2]!, pts[n - 1]!));
  const out: Bezier[] = [];
  fitCubic(pts, 0, n - 1, tHat1, tHat2, maxError * maxError, out);
  return out;
}

/**
 * Fits `pts` (no repeated points) with the end tangents given, and `centre(i)` for the
 * tangent where a fit splits at point i (pointing back along the path). For noisy input,
 * whose neighbouring points say little about direction.
 */
export function fitWithTangents(pts: Vec[], maxError: number, tHat1: Vec, tHat2: Vec, centre: (i: number) => Vec): Bezier[] {
  if (pts.length < 2) return [];
  const out: Bezier[] = [];
  fitCubic(pts, 0, pts.length - 1, tHat1, tHat2, maxError * maxError, out, centre);
  return out;
}

const MAX_REPARAM = 4;

function fitCubic(d: Vec[], first: number, last: number, tHat1: Vec, tHat2: Vec, errSq: number, out: Bezier[], centre?: (i: number) => Vec): void {
  if (last - first === 1) {
    // Given directions (noisy input) say nothing about one short chord: keep it straight.
    if (centre) {
      out.push(straight(d[first]!, d[last]!));
      return;
    }
    const third = dist(d[first]!, d[last]!) / 3;
    const bez = { p0: d[first]!, p1: add(d[first]!, scale(tHat1, third)), p2: add(d[last]!, scale(tHat2, third)), p3: d[last]! };
    out.push(handlesCross(bez) ? straight(d[first]!, d[last]!) : bez);
    return;
  }
  // With given directions (noisy input) a least-squares fit can grow handles longer than the
  // curve and loop out between the samples, where the error isn't measured: split instead.
  const ok = (b: Bezier) => !handlesCross(b) && !(centre && longHandles(b));
  let u = chordLengthParameterize(d, first, last);
  let bez = generateBezier(d, first, last, u, tHat1, tHat2);
  let { maxErr, split } = computeMaxError(d, first, last, bez, u);
  if (maxErr < errSq && ok(bez)) {
    out.push(bez);
    return;
  }
  if (maxErr < errSq * 4 && ok(bez)) {
    for (let i = 0; i < MAX_REPARAM; i++) {
      u = reparameterize(d, first, u, bez);
      bez = generateBezier(d, first, last, u, tHat1, tHat2);
      ({ maxErr, split } = computeMaxError(d, first, last, bez, u));
      if (maxErr < errSq && ok(bez)) {
        out.push(bez);
        return;
      }
    }
  }
  let center = centre ? normalize(centre(split)) : normalize(sub(d[split - 1]!, d[split + 1]!));
  if (center.x === 0 && center.y === 0) center = normalize(sub(d[split - 1]!, d[split]!));
  fitCubic(d, first, split, tHat1, center, errSq, out, centre);
  fitCubic(d, split, last, scale(center, -1), tHat2, errSq, out, centre);
}

/** Handles that pass each other along the chord make the curve loop back on itself. */
function handlesCross(b: Bezier): boolean {
  const chord = sub(b.p3, b.p0);
  const len2 = dot(chord, chord);
  if (len2 < 1e-12) return false;
  return dot(sub(b.p1, b.p0), chord) / len2 > dot(sub(b.p2, b.p0), chord) / len2 + 1e-9;
}

function longHandles(b: Bezier): boolean {
  const chord = dist(b.p0, b.p3);
  return dist(b.p0, b.p1) > chord || dist(b.p3, b.p2) > chord;
}

function straight(a: Vec, b: Vec): Bezier {
  return { p0: a, p1: add(a, scale(sub(b, a), 1 / 3)), p2: add(a, scale(sub(b, a), 2 / 3)), p3: b };
}

function chordLengthParameterize(d: Vec[], first: number, last: number): number[] {
  const u = [0];
  for (let i = first + 1; i <= last; i++) u.push(u[u.length - 1]! + dist(d[i]!, d[i - 1]!));
  const total = u[u.length - 1]!;
  return u.map((v) => v / total);
}

function generateBezier(d: Vec[], first: number, last: number, u: number[], tHat1: Vec, tHat2: Vec): Bezier {
  const p0 = d[first]!;
  const p3 = d[last]!;
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < u.length; i++) {
    const t = u[i]!;
    const v = 1 - t;
    const b0 = v * v * v, b1 = 3 * t * v * v, b2 = 3 * t * t * v, b3 = t * t * t;
    const a1 = scale(tHat1, b1);
    const a2 = scale(tHat2, b2);
    c00 += dot(a1, a1);
    c01 += dot(a1, a2);
    c11 += dot(a2, a2);
    const tmp = sub(d[first + i]!, add(scale(p0, b0 + b1), scale(p3, b2 + b3)));
    x0 += dot(a1, tmp);
    x1 += dot(a2, tmp);
  }
  const det = c00 * c11 - c01 * c01;
  let alphaL = det === 0 ? 0 : (x0 * c11 - x1 * c01) / det;
  let alphaR = det === 0 ? 0 : (c00 * x1 - c01 * x0) / det;
  const segLen = dist(p0, p3);
  const eps = 1e-6 * segLen;
  if (!(alphaL > eps) || !(alphaR > eps)) alphaL = alphaR = segLen / 3;
  return { p0, p1: add(p0, scale(tHat1, alphaL)), p2: add(p3, scale(tHat2, alphaR)), p3 };
}

function computeMaxError(d: Vec[], first: number, last: number, bez: Bezier, u: number[]): { maxErr: number; split: number } {
  let maxErr = 0;
  let split = Math.floor((last - first + 1) / 2) + first;
  for (let i = first + 1; i < last; i++) {
    const p = bezierAt(bez, u[i - first]!);
    const e = (p.x - d[i]!.x) ** 2 + (p.y - d[i]!.y) ** 2;
    if (e >= maxErr) {
      maxErr = e;
      split = i;
    }
  }
  return { maxErr, split };
}

function reparameterize(d: Vec[], first: number, u: number[], bez: Bezier): number[] {
  return u.map((t, i) => newtonRaphson(bez, d[first + i]!, t));
}

function newtonRaphson(b: Bezier, p: Vec, t: number): number {
  const q = bezierAt(b, t);
  const v = 1 - t;
  const d1 = add(add(scale(sub(b.p1, b.p0), 3 * v * v), scale(sub(b.p2, b.p1), 6 * v * t)), scale(sub(b.p3, b.p2), 3 * t * t));
  const d2 = add(scale(add(sub(b.p2, scale(b.p1, 2)), b.p0), 6 * v), scale(add(sub(b.p3, scale(b.p2, 2)), b.p1), 6 * t));
  const num = dot(sub(q, p), d1);
  const den = dot(d1, d1) + dot(sub(q, p), d2);
  if (den === 0) return t;
  const next = t - num / den;
  return Number.isFinite(next) ? Math.min(1, Math.max(0, next)) : t;
}

// ---------- cleanup ----------

/** strength 0..1; `size` is the pen size, so the tidy-up scales with the pen. */
export function cleanup(pts: RawSample[], strength: number, size: number): RawSample[] {
  const q = dedupe(pts);
  if (strength <= 0 || q.length <= 2) return pts.map((s) => ({ ...s }));
  const simplified = rdp(q, strength * size * 0.5);
  const curves = fitCurves(simplified, strength * size * 2);
  if (curves.length === 0) return pts.map((s) => ({ ...s }));

  const xy: Vec[] = [curves[0]!.p0];
  sampleCurves(curves, xy);
  return carry(q, xy);
}

/** Appends points along each curve (not its start), about RESAMPLE_SPACING apart. */
export function sampleCurves(curves: Bezier[], xy: Vec[]): void {
  for (const c of curves) {
    const approx = (dist(c.p0, c.p1) + dist(c.p1, c.p2) + dist(c.p2, c.p3) + dist(c.p0, c.p3)) / 2;
    const n = Math.max(1, Math.ceil(approx / RESAMPLE_SPACING));
    for (let k = 1; k <= n; k++) xy.push(bezierAt(c, k / n));
  }
}

/** New positions `xy` along the path `q`, with pressure and time carried over by normalised arc length. */
export function carry(q: RawSample[], xy: Vec[]): RawSample[] {
  const srcCum = cumulativeLengths(q);
  const srcTotal = srcCum[srcCum.length - 1]!;
  const dstCum = cumulativeLengths(xy);
  const dstTotal = dstCum[dstCum.length - 1]!;
  let seg = 1;
  return xy.map((pt, i) => {
    const s = dstTotal === 0 ? 0 : (dstCum[i]! / dstTotal) * srcTotal;
    while (seg < srcCum.length - 1 && srcCum[seg]! < s) seg++;
    const a = q[seg - 1]!;
    const b = q[seg]!;
    const len = srcCum[seg]! - srcCum[seg - 1]!;
    const src = lerpSample(a, b, len === 0 ? 0 : Math.min(1, Math.max(0, (s - srcCum[seg - 1]!) / len)));
    return { x: pt.x, y: pt.y, p: src.p, t: src.t };
  });
}
