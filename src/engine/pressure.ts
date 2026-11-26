// Pressure → width. The curve is shaped like CSS cubic-bezier(x1, y1, x2, y2).
import { SPEED_REF } from "./constants";
import type { RawSample, StrokePoint } from "./types";
import { clamp, dist } from "./vec";

export type Curve = [x1: number, y1: number, x2: number, y2: number];
export const LINEAR: Curve = [1 / 3, 1 / 3, 2 / 3, 2 / 3];

export interface PressureConfig {
  curve: Curve;
  /** 0..1, how strongly pressure flicker is smoothed out. */
  smoothing: number;
  /** 0..1, width at zero pressure as a share of the pen size. */
  minWidthRatio: number;
  /** -1..1. Positive thins fast strokes, negative thickens them. */
  speedInfluence: number;
}

function bezier(u: number, a: number, b: number): number {
  const v = 1 - u;
  return 3 * v * v * u * a + 3 * v * u * u * b + u * u * u;
}

export function applyCurve(p: number, c: Curve): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (bezier(mid, c[0], c[2]) < p) lo = mid;
    else hi = mid;
  }
  return clamp(bezier((lo + hi) / 2, c[1], c[3]), 0, 1);
}

export function smoothPressure(s: RawSample[], amount: number): RawSample[] {
  if (amount <= 0) return s.map((q) => ({ ...q }));
  const alpha = 1 - clamp(amount, 0, 1) * 0.9;
  let p = s[0]?.p ?? 0;
  return s.map((q) => {
    p += alpha * (q.p - p);
    return { ...q, p };
  });
}

const SPEED_ALPHA = 0.2;

export function computeWidths(pts: RawSample[], size: number, cfg: PressureConfig): StrokePoint[] {
  let speed = 0;
  return pts.map((q, i) => {
    const prev = pts[i - 1];
    // Points sharing a timestamp (catch-up tail, duplicate reports) carry no speed information.
    if (prev && q.t > prev.t) speed += SPEED_ALPHA * (dist(prev, q) / (q.t - prev.t) - speed);
    const pressureW = cfg.minWidthRatio + (1 - cfg.minWidthRatio) * applyCurve(q.p, cfg.curve);
    const speedF = 1 - cfg.speedInfluence * clamp(speed / SPEED_REF, 0, 1);
    return { ...q, w: clamp(size * pressureW * speedF, 0.05 * size, 2 * size) };
  });
}
