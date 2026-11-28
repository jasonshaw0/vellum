// Tidy-up when the pen lifts (engine 2). Unlike the older cleanup (cleanup.ts), which used one
// fixed tolerance per pen, this one:
// - works at the size the hand moved: distances are in screen px while writing (page × hand);
// - removes only the wobble the stroke actually has, and never moves ink more than a small
//   share of the stroke's own size, so dots, small loops and subscripts keep their shape;
// - keeps sharp corners (each side is fitted on its own);
// - can trim the little hooks where the pen lands and lifts, and close loops that nearly meet.
import { carry, fitWithTangents, sampleCurves } from "./cleanup";
import { stabilise } from "./stabilise";
import type { RawSample, Vec } from "./types";
import { cumulativeLengths, dedupe } from "./vec";

// Hooks (hand px, degrees).
const HOOK_PX = 8;
const HOOK_MIN_PX = 1;
const HOOK_TURN = 70;
const HOOK_LOOKAHEAD_PX = 25;
const HOOK_MAX_SHARE = 0.12;
const HOOK_MIN_STROKE_PX = 15;
/**
 * A hook is made as the pen lands or lifts, so it is light: its mean pressure is under this
 * share of the stroke's median. A deliberate mark (the flag of a 1) is written at full pressure
 * and kept. With no pressure (a mouse) nothing is a hook.
 */
const HOOK_PRESSURE = 0.6;
// Corners.
const CORNER_TURN = 55;
const CORNER_WINDOW_PX = 6;
/** Turning over half the window as a share of the whole: about 1 at a corner, 0.5 on a curve. */
const CORNER_SHARPNESS = 0.75;
// Tolerance.
const WOBBLE_K = 2.5;
const MIN_PX = 0.6;
const MAX_PX = 4;
/** Ink never moves more than this share of the stroke's bounding-box diagonal... */
const CAP_DIAG = 0.03;
/** ...nor more than this many pen widths. */
const CAP_SIZE = 1.5;
/** The fit aims a little inside the cap, since the curve is checked only at the samples. */
const FIT_MARGIN = 0.65;
// Loops.
const LOOP_TURN = 300;
const LOOP_GAP_PX = 6;
const LOOP_GAP_SHARE = 0.08;
const LOOP_EASE_SHARE = 0.15;
const LOOP_MIN_STRENGTH = 0.6;
/** Strokes shorter than this, or smaller across than MIN_EXTENT_PX (a dot), are left as written (hand px). */
const MIN_STROKE_PX = 4;
const MIN_EXTENT_PX = 6;
/** Points the fit may skip, as a share of the tolerance (keeps long strokes quick). */
const SIMPLIFY = 0.5;

export interface TidyOptions {
  /** 0..1 */
  strength: number;
  hooks: boolean;
  loops: boolean;
  /** Pen size, page units. */
  size: number;
  /** Screen px per page unit while it was written. */
  hand: number;
}

const DEG = 180 / Math.PI;

/** A path measured by arc length. */
class Arc {
  readonly cum: number[];
  constructor(readonly pts: Vec[]) {
    this.cum = cumulativeLengths(pts);
  }
  get length(): number {
    return this.cum[this.cum.length - 1] ?? 0;
  }
  at(s: number): Vec {
    const { pts, cum } = this;
    if (s <= 0) return pts[0]!;
    if (s >= this.length) return pts[pts.length - 1]!;
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid]! < s) lo = mid;
      else hi = mid;
    }
    const len = cum[hi]! - cum[lo]!;
    const u = len === 0 ? 0 : (s - cum[lo]!) / len;
    return { x: pts[lo]!.x + (pts[hi]!.x - pts[lo]!.x) * u, y: pts[lo]!.y + (pts[hi]!.y - pts[lo]!.y) * u };
  }
}

const dir = (a: Vec, b: Vec): Vec => {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  return l === 0 ? { x: 0, y: 0 } : { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
};
/** Angle between two directions, 0..180 degrees. */
const turnDeg = (u: Vec, v: Vec) => Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y))) * DEG;

const smooth = (pts: RawSample[]) => stabilise(pts, { method: { kind: "gaussian", sigma: 2 }, catchUp: false });
const finite = (s: RawSample[]) => s.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y) && Number.isFinite(q.p) && Number.isFinite(q.t));

/** How much the path wobbles about its own smooth course: RMS distance, page units. */
export function wobble(pts: RawSample[]): number {
  const q = dedupe(pts);
  if (q.length < 3) return 0;
  const sm = smooth(q);
  let sum = 0;
  for (let i = 0; i < q.length; i++) sum += (q[i]!.x - sm[i]!.x) ** 2 + (q[i]!.y - sm[i]!.y) ** 2;
  return Math.sqrt(sum / q.length);
}

const meanP = (s: RawSample[]) => s.reduce((a, q) => a + q.p, 0) / s.length;
function medianP(s: RawSample[]): number {
  const ps = s.map((q) => q.p).sort((a, b) => a - b);
  return ps[ps.length >> 1] ?? 0;
}

/** Drops a short, sharp, light turn at either end: the pen sliding as it lands or lifts. */
export function trimHooks(pts: RawSample[], hand: number): RawSample[] {
  const arc = new Arc(pts);
  const L = arc.length;
  const n = pts.length;
  if (n < 4 || L * hand < HOOK_MIN_STROKE_PX) return pts.map((s) => ({ ...s }));
  const H = HOOK_PX / hand, A = HOOK_LOOKAHEAD_PX / hand, minHook = HOOK_MIN_PX / hand;
  const { cum } = arc;
  let start = 0, end = n - 1;
  let best = 0;
  for (let j = 1; j < n - 1 && cum[j]! <= H; j++) {
    if (cum[j]! < minHook) continue;
    const t = turnDeg(dir(pts[0]!, pts[j]!), dir(pts[j]!, arc.at(cum[j]! + A)));
    if (t > best) [best, start] = [t, j];
  }
  const light = HOOK_PRESSURE * medianP(pts);
  if (best <= HOOK_TURN || cum[start]! > HOOK_MAX_SHARE * L || !(meanP(pts.slice(0, start + 1)) < light)) start = 0;
  best = 0;
  for (let j = n - 2; j > 0 && L - cum[j]! <= H; j--) {
    if (L - cum[j]! < minHook) continue;
    const t = turnDeg(dir(arc.at(cum[j]! - A), pts[j]!), dir(pts[j]!, pts[n - 1]!));
    if (t > best) [best, end] = [t, j];
  }
  if (best <= HOOK_TURN || L - cum[end]! > HOOK_MAX_SHARE * L || !(meanP(pts.slice(end)) < light)) end = n - 1;
  if (end - start < 2) return pts.map((s) => ({ ...s }));
  return pts.slice(start, end + 1).map((s) => ({ ...s }));
}

/** Indices (into `pts`) of sharp corners: a k, a 4, the point of a v. */
export function findCorners(pts: RawSample[], hand: number): number[] {
  if (pts.length < 5) return [];
  const sm = smooth(pts);
  const arc = new Arc(sm);
  const L = arc.length;
  // Never narrower than a few samples, or sensor noise reads as corners when zoomed far in.
  const W = Math.max(CORNER_WINDOW_PX / hand, (3 * L) / (pts.length - 1));
  if (L < 4 * W) return [];
  const turnAt = (i: number, w: number) => {
    const s = arc.cum[i]!;
    return turnDeg(dir(arc.at(s - w), sm[i]!), dir(sm[i]!, arc.at(s + w)));
  };
  const out: number[] = [];
  let runBest = -1, runT = 0;
  const close = () => {
    if (runBest >= 0 && turnAt(runBest, W / 2) >= CORNER_SHARPNESS * runT) {
      const prev = out[out.length - 1];
      if (prev === undefined || arc.cum[runBest]! - arc.cum[prev]! >= W) out.push(runBest);
    }
    runBest = -1;
    runT = 0;
  };
  for (let i = 1; i < pts.length - 1; i++) {
    const s = arc.cum[i]!;
    const t = s >= W && s <= L - W ? turnAt(i, W) : 0;
    if (t > CORNER_TURN) {
      if (t > runT) [runT, runBest] = [t, i];
    } else close();
  }
  close();
  return out;
}

/** Turning along the path, signed, in degrees (a full loop is about ±360). */
function netTurn(pts: Vec[]): number {
  let sum = 0, prev: Vec | null = null;
  for (let i = 1; i < pts.length; i++) {
    const d = dir(pts[i - 1]!, pts[i]!);
    if (d.x === 0 && d.y === 0) continue;
    if (prev) sum += Math.atan2(prev.x * d.y - prev.y * d.x, prev.x * d.x + prev.y * d.y);
    prev = d;
  }
  return sum * DEG;
}

/** Eases the end of a loop that nearly meets onto its start. */
function closeLoop(xy: Vec[], hand: number): Vec[] {
  const arc = new Arc(xy);
  const L = arc.length;
  const a = xy[0]!, b = xy[xy.length - 1]!;
  const gap = Math.hypot(b.x - a.x, b.y - a.y);
  if (gap === 0 || gap > Math.max(LOOP_GAP_PX / hand, LOOP_GAP_SHARE * L) || Math.abs(netTurn(xy)) < LOOP_TURN) return xy;
  const from = L * (1 - LOOP_EASE_SHARE);
  const dx = a.x - b.x, dy = a.y - b.y;
  return xy.map((p, i) => {
    const s = arc.cum[i]!;
    if (s <= from) return p;
    const u = (s - from) / (L - from);
    const k = u * u * (3 - 2 * u);
    return { x: p.x + dx * k, y: p.y + dy * k };
  });
}

/** Bounding-box diagonal. */
function extent(pts: Vec[]): number {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return Math.hypot(maxX - minX, maxY - minY);
}

/** Ramer-Douglas-Peucker over pts[a..b], as indices (so directions can be looked up). */
function simplify(pts: Vec[], a: number, b: number, eps: number): number[] {
  const keep = new Uint8Array(b - a + 1);
  keep[0] = keep[b - a] = 1;
  const stack: [number, number][] = [[a, b]];
  while (stack.length) {
    const [i, j] = stack.pop()!;
    const p = pts[i]!, r = pts[j]!;
    const dx = r.x - p.x, dy = r.y - p.y, len = Math.hypot(dx, dy);
    let best = -1, bestD = eps;
    for (let k = i + 1; k < j; k++) {
      const q = pts[k]!;
      const d = len === 0 ? Math.hypot(q.x - p.x, q.y - p.y) : Math.abs(dy * (q.x - p.x) - dx * (q.y - p.y)) / len;
      if (d > bestD) [bestD, best] = [d, k];
    }
    if (best >= 0) {
      keep[best - a] = 1;
      stack.push([i, best], [best, j]);
    }
  }
  const out: number[] = [];
  keep.forEach((v, k) => v && out.push(a + k));
  return out;
}

export function tidy(pts: RawSample[], o: TidyOptions): RawSample[] {
  const hand = Number.isFinite(o.hand) && o.hand > 0 ? Math.min(50, Math.max(0.05, o.hand)) : 1;
  const copy = () => pts.map((s) => ({ ...s }));
  let q = dedupe(pts);
  if (q.length < 4 || new Arc(q).length * hand < MIN_STROKE_PX || extent(q) * hand < MIN_EXTENT_PX) return copy();
  if (o.hooks) q = trimHooks(q, hand);
  if (o.strength <= 0) return q;

  const sm = smooth(q);
  const arc = new Arc(sm);
  const diag = extent(q);
  const want = (o.strength * Math.min(MAX_PX, Math.max(MIN_PX, WOBBLE_K * wobble(q) * hand))) / hand;
  const tol = FIT_MARGIN * Math.min(want, CAP_DIAG * diag, CAP_SIZE * o.size);
  if (!(tol > 0)) return q;

  // Directions come from the smoothed path, over a reach a few tolerances long.
  const reach = Math.max(2 * tol, 3 / hand, (2 * arc.length) / (q.length - 1));
  const breaks = [0, ...findCorners(q, hand), q.length - 1];
  const xy: Vec[] = [q[0]!];
  for (let k = 1; k < breaks.length; k++) {
    const a = breaks[k - 1]!, b = breaks[k]!;
    if (b - a < 3) {
      for (let i = a + 1; i <= b; i++) xy.push(q[i]!);
      continue;
    }
    const sa = arc.cum[a]!, sb = arc.cum[b]!;
    const along = (s: number) => arc.at(Math.min(sb, Math.max(sa, s)));
    const t1 = dir(sm[a]!, along(sa + reach));
    const t2 = dir(sm[b]!, along(sb - reach));
    const keep = simplify(q, a, b, SIMPLIFY * tol);
    const centre = (i: number) => dir(along(arc.cum[keep[i]!]! + reach), along(arc.cum[keep[i]!]! - reach));
    const curves = fitWithTangents(keep.map((i) => q[i]!), tol, t1, t2, centre);
    if (curves.length) sampleCurves(curves, xy);
    else for (let i = a + 1; i <= b; i++) xy.push(q[i]!);
  }
  const shaped = o.loops && o.strength >= LOOP_MIN_STRENGTH ? closeLoop(xy, hand) : xy;
  const out = carry(q, shaped);
  return finite(out) ? out : q;
}
