// Centreline shaping: spline through the samples, even spacing, tapered ends.
import type { RawSample, StrokePoint } from "./types";
import { cumulativeLengths, dedupe, dist, lerpSample } from "./vec";

/**
 * Centripetal Catmull-Rom spline (alpha 0.5) through every point.
 * Each segment is split into ceil(chord / (spacing/2)) pieces; p and t are interpolated linearly.
 */
export function catmullRom(pts: RawSample[], spacing: number): RawSample[] {
  const q = dedupe(pts);
  if (q.length <= 2) return q.length === 2 ? resample(q, spacing) : q.map((s) => ({ ...s }));
  const n = q.length;
  const at = (i: number): RawSample => {
    if (i < 0) return mirror(q[0]!, q[1]!);
    if (i >= n) return mirror(q[n - 1]!, q[n - 2]!);
    return q[i]!;
  };
  const out: RawSample[] = [{ ...q[0]! }];
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1), p1 = q[i]!, p2 = q[i + 1]!, p3 = at(i + 2);
    const parts = Math.max(1, Math.ceil(dist(p1, p2) / (spacing / 2)));
    for (let k = 1; k < parts; k++) {
      const u = k / parts;
      const { x, y } = centripetal(p0, p1, p2, p3, u);
      const lin = lerpSample(p1, p2, u);
      out.push({ x, y, p: lin.p, t: lin.t });
    }
    out.push({ ...p2 });
  }
  return out;
}

function mirror(end: RawSample, next: RawSample): RawSample {
  return { x: 2 * end.x - next.x, y: 2 * end.y - next.y, p: end.p, t: end.t };
}

/** Barry–Goldman evaluation of the centripetal Catmull-Rom segment p1→p2 at u in [0,1]. */
function centripetal(p0: RawSample, p1: RawSample, p2: RawSample, p3: RawSample, u: number): { x: number; y: number } {
  const knot = (a: RawSample, b: RawSample) => Math.max(1e-6, Math.sqrt(dist(a, b)));
  const t0 = 0;
  const t1 = t0 + knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const mix = (a: { x: number; y: number }, b: { x: number; y: number }, ta: number, tb: number) => {
    const wa = (tb - t) / (tb - ta), wb = (t - ta) / (tb - ta);
    return { x: a.x * wa + b.x * wb, y: a.y * wa + b.y * wb };
  };
  const a1 = mix(p0, p1, t0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  const b1 = mix(a1, a2, t0, t2);
  const b2 = mix(a2, a3, t1, t3);
  return mix(b1, b2, t1, t2);
}

/** Points every `spacing` along the arc; the first and last input points are kept exactly. */
export function resample<T extends RawSample>(pts: T[], spacing: number): RawSample[] {
  if (pts.length <= 1) return pts.map((s) => ({ ...s }));
  const cum = cumulativeLengths(pts);
  const total = cum[cum.length - 1]!;
  const out: RawSample[] = [{ ...pts[0]! }];
  let seg = 1;
  for (let k = 1; k * spacing < total - 1e-9; k++) {
    const s = k * spacing;
    while (cum[seg]! < s) seg++;
    const a = pts[seg - 1]!, b = pts[seg]!;
    const len = cum[seg]! - cum[seg - 1]!;
    out.push(lerpSample(a, b, len === 0 ? 0 : (s - cum[seg - 1]!) / len));
  }
  const last = pts[pts.length - 1]!;
  out.push({ x: last.x, y: last.y, p: last.p, t: last.t });
  return out;
}

export interface TaperConfig {
  /** Taper length at the start, page units. 0 = none. */
  start: number;
  /** Taper length at the end, page units. 0 = none. */
  end: number;
}

const easeOutQuad = (x: number) => 1 - (1 - x) * (1 - x);
const TAPER_FLOOR = 0.1;

export function taper(pts: StrokePoint[], cfg: TaperConfig): StrokePoint[] {
  const cum = cumulativeLengths(pts);
  const total = cum[cum.length - 1] ?? 0;
  // Nothing to taper on a dot; tapering it would make it vanish.
  if ((cfg.start <= 0 && cfg.end <= 0) || total === 0) return pts.map((q) => ({ ...q }));
  const k = cfg.start + cfg.end > total ? total / (cfg.start + cfg.end) : 1;
  const start = cfg.start * k, end = cfg.end * k;
  const factor = (d: number, len: number) => (len <= 0 ? 1 : TAPER_FLOOR + (1 - TAPER_FLOOR) * easeOutQuad(Math.min(1, d / len)));
  return pts.map((q, i) => ({ ...q, w: q.w * factor(cum[i]!, start) * factor(total - cum[i]!, end) }));
}
