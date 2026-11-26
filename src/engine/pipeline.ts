// Raw pen samples + a pen preset -> stroke geometry. Pure and batch: the live
// preview simply re-runs this on every frame with `final: false`.
import type { PenPreset } from "../pens/types";
import { cleanup } from "./cleanup";
import { RESAMPLE_SPACING } from "./constants";
import { catmullRom, resample, taper } from "./geometry";
import { computeWidths, smoothPressure } from "./pressure";
import { stabilise } from "./stabilise";
import type { BBox, RawSample, StrokeGeometry, StrokePoint } from "./types";

export function buildStroke(raw: RawSample[], pen: PenPreset, opts: { final: boolean }): StrokeGeometry {
  if (raw.length === 0) return { points: [], bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 } };
  let s = stabilise(raw, pen.stabiliser);
  if (opts.final && pen.cleanup.strength > 0) s = cleanup(s, pen.cleanup.strength, pen.size);
  s = smoothPressure(s, pen.pressure.smoothing);
  s = resample(catmullRom(s, RESAMPLE_SPACING), RESAMPLE_SPACING);
  const points = taper(computeWidths(s, pen.size, pen.pressure), pen.taper);
  return { points, bbox: bboxOf(points) };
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
