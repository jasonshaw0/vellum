// Raw pen samples + a pen preset -> stroke geometry. Pure and batch: the live
// preview simply re-runs this on every frame with `final: false`.
import type { PenPreset } from "../pens/types";
import { cleanup } from "./cleanup";
import { HAND_REF, RESAMPLE_SPACING } from "./constants";
import { catmullRom, resample, taper } from "./geometry";
import { computeWidths, smoothPressure } from "./pressure";
import { stabilise } from "./stabilise";
import { tidy } from "./tidy";
import type { BBox, RawSample, StrokeGeometry, StrokePoint } from "./types";
import { cumulativeLengths } from "./vec";

export interface BuildOpts {
  final: boolean;
  /** Screen px per page unit when the stroke was written (Stroke.hand). */
  hand?: number;
}

/** The pen's path once steadied: the stabiliser, then (when final) the tidy-up on lift. */
export function steadied(raw: RawSample[], pen: PenPreset, opts: BuildOpts): RawSample[] {
  const hand = opts.hand ?? HAND_REF;
  if (pen.engine !== 2) {
    const s = stabilise(raw, pen.stabiliser);
    return opts.final && pen.cleanup.strength > 0 ? cleanup(s, pen.cleanup.strength, pen.size) : s;
  }
  const s = stabilise(raw, pen.stabiliser, hand / HAND_REF);
  const { strength, hooks = false, loops = false } = pen.cleanup;
  return opts.final && (strength > 0 || hooks) ? tidy(s, { strength, hooks, loops, size: pen.size, hand }) : s;
}

export function buildStroke(raw: RawSample[], pen: PenPreset, opts: BuildOpts): StrokeGeometry {
  if (raw.length === 0) return { points: [], bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 } };
  let s = steadied(raw, pen, opts);
  s = collapseTap(s, pen.size);
  s = smoothPressure(s, pen.pressure.smoothing);
  s = resample(catmullRom(s, RESAMPLE_SPACING), RESAMPLE_SPACING);
  const points = taper(computeWidths(s, pen.size, pen.pressure), pen.taper);
  return { points, bbox: bboxOf(points) };
}

/**
 * A real tap wobbles by a fraction of a unit. Left as a tiny line it gets tapered to
 * almost nothing (or a flat-cap sliver), so anything shorter than this becomes one dot.
 */
function collapseTap(s: RawSample[], size: number): RawSample[] {
  if (s.length < 2) return s;
  const len = cumulativeLengths(s)[s.length - 1]!;
  if (len >= Math.max(RESAMPLE_SPACING, 0.5 * size)) return s;
  let x = 0, y = 0, p = 0;
  for (const q of s) {
    x += q.x;
    y += q.y;
    p = Math.max(p, q.p);
  }
  return [{ x: x / s.length, y: y / s.length, p, t: s[0]!.t }];
}

export function bboxOf(points: StrokePoint[]): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    const r = p.w / 2;
    minX = Math.min(minX, p.x - r);
    minY = Math.min(minY, p.y - r);
    maxX = Math.max(maxX, p.x + r);
    maxY = Math.max(maxY, p.y + r);
  }
  return { minX, minY, maxX, maxY };
}
