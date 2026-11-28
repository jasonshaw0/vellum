// Position stabilisers. Each filters x/y only; p and t come from the raw sample
// at the same index (or, for catch-up points, from the last raw sample).
import { RESAMPLE_SPACING } from "./constants";
import type { RawSample } from "./types";
import { dist } from "./vec";

export type StabiliserMethod =
  | { kind: "none" }
  /** One Euro filter (Casiez et al. 2012). minCutoff in Hz; beta scales cutoff with speed. */
  | { kind: "oneEuro"; minCutoff: number; beta: number }
  /** Gaussian-weighted moving average; sigma in samples. */
  | { kind: "gaussian"; sigma: number }
  /** "Lazy nib": the ink only moves once the pen is further than `length` page units away. */
  | { kind: "pulledString"; length: number }
  /** Ink follows the pen like a weight on a spring. mass >= 1, drag 0..1. */
  | { kind: "spring"; mass: number; drag: number };

export interface StabiliserConfig {
  method: StabiliserMethod;
  /** When the pen lifts, draw the remaining distance so the stroke ends where the pen did. */
  catchUp: boolean;
}

/**
 * `scale` is the zoom relative to the one the numbers were tuned at (hand / HAND_REF): the
 * pulled string and One Euro's speed response then work on screen distances, so writing feels
 * the same zoomed in or out. 1 (the default) is the behaviour strokes always had.
 */
export function stabilise(raw: RawSample[], cfg: StabiliserConfig, scale = 1): RawSample[] {
  if (raw.length <= 1) return raw.map((s) => ({ ...s }));
  const k = Number.isFinite(scale) && scale > 0 ? Math.min(50, Math.max(0.05, scale)) : 1;
  const out = filter(raw, cfg.method, k);
  return cfg.catchUp ? catchUp(out, raw[raw.length - 1]!) : out;
}

function filter(raw: RawSample[], m: StabiliserMethod, k: number): RawSample[] {
  switch (m.kind) {
    case "none":
      return raw.map((s) => ({ ...s }));
    case "oneEuro":
      return oneEuro(raw, m.minCutoff, m.beta * k);
    case "gaussian":
      return gaussian(raw, m.sigma);
    case "pulledString":
      return pulledString(raw, m.length / k);
    case "spring":
      return spring(raw, m.mass, m.drag);
  }
}

const D_CUTOFF = 1;

function smoothingFactor(cutoff: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

function oneEuro(raw: RawSample[], minCutoff: number, beta: number): RawSample[] {
  const first = raw[0]!;
  const out: RawSample[] = [{ ...first }];
  let x = first.x, y = first.y, dx = 0, dy = 0, prevT = first.t;
  for (let i = 1; i < raw.length; i++) {
    const s = raw[i]!;
    const dt = Math.max(0.001, (s.t - prevT) / 1000);
    prevT = s.t;
    const aD = smoothingFactor(D_CUTOFF, dt);
    dx += aD * ((s.x - x) / dt - dx);
    dy += aD * ((s.y - y) / dt - dy);
    // One cutoff from the 2D speed for both axes. Per-axis cutoffs distort curves:
    // at the top of a wave y slows to zero, lags behind, then snaps back.
    const a = smoothingFactor(minCutoff + beta * Math.hypot(dx, dy), dt);
    x += a * (s.x - x);
    y += a * (s.y - y);
    out.push({ x, y, p: s.p, t: s.t });
  }
  return out;
}

function gaussian(raw: RawSample[], sigma: number): RawSample[] {
  const radius = Math.ceil(3 * sigma);
  const n = raw.length;
  return raw.map((s, i) => {
    // Shrink the window symmetrically near the ends so the endpoints stay put.
    const r = Math.min(radius, i, n - 1 - i);
    let sx = 0, sy = 0, sw = 0;
    for (let k = -r; k <= r; k++) {
      const w = Math.exp(-(k * k) / (2 * sigma * sigma));
      const q = raw[i + k]!;
      sx += q.x * w;
      sy += q.y * w;
      sw += w;
    }
    return { x: sx / sw, y: sy / sw, p: s.p, t: s.t };
  });
}

function pulledString(raw: RawSample[], length: number): RawSample[] {
  const first = raw[0]!;
  const out: RawSample[] = [{ ...first }];
  let cx = first.x, cy = first.y;
  for (let i = 1; i < raw.length; i++) {
    const s = raw[i]!;
    const d = Math.hypot(s.x - cx, s.y - cy);
    if (d <= length) continue;
    const u = (d - length) / d;
    cx += (s.x - cx) * u;
    cy += (s.y - cy) * u;
    out.push({ x: cx, y: cy, p: s.p, t: s.t });
  }
  return out;
}

/** Below this the spring barely loses energy and the ink keeps oscillating. */
export const MIN_SPRING_DRAG = 0.05;

function spring(raw: RawSample[], mass: number, dragIn: number): RawSample[] {
  const drag = Math.max(MIN_SPRING_DRAG, dragIn);
  const first = raw[0]!;
  let x = first.x, y = first.y, vx = 0, vy = 0;
  return raw.map((s) => {
    vx = vx * (1 - drag) + (s.x - x) / mass;
    vy = vy * (1 - drag) + (s.y - y) / mass;
    x += vx;
    y += vy;
    return { x, y, p: s.p, t: s.t };
  });
}

function catchUp(out: RawSample[], last: RawSample): RawSample[] {
  const end = out[out.length - 1]!;
  const d = dist(end, last);
  if (d < 1e-9) return out;
  const steps = Math.max(1, Math.ceil(d / RESAMPLE_SPACING));
  for (let k = 1; k <= steps; k++) {
    const u = k / steps;
    out.push({ x: end.x + (last.x - end.x) * u, y: end.y + (last.y - end.y) * u, p: last.p, t: last.t });
  }
  return out;
}
