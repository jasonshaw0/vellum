// Pencil-style rendering: textured stamps placed along the centreline.
import { mulberry32 } from "../engine/random";
import type { StrokePoint } from "../engine/types";
import { cumulativeLengths, lerp } from "../engine/vec";

export interface Stamp {
  x: number;
  y: number;
  r: number;
  alpha: number;
}

const MIN_STEP = 0.25;

export function placeStamps(pts: StrokePoint[], cfg: { spacing: number; jitter: number }, opacity: number, seed: number): Stamp[] {
  if (pts.length === 0) return [];
  const rnd = mulberry32(seed);
  const cum = cumulativeLengths(pts);
  const total = cum[cum.length - 1]!;
  const out: Stamp[] = [];
  let seg = 1;
  for (let s = 0; s <= total + 1e-9; ) {
    while (seg < pts.length - 1 && cum[seg]! < s) seg++;
    const a = pts[Math.max(0, seg - 1)]!;
    const b = pts[Math.min(pts.length - 1, seg)]!;
    const len = (cum[seg] ?? 0) - (cum[seg - 1] ?? 0);
    const u = len > 0 ? Math.min(1, Math.max(0, (s - cum[seg - 1]!) / len)) : 0;
    const w = lerp(a.w, b.w, u);
    const p = lerp(a.p, b.p, u);
    const jx = cfg.jitter * w * (rnd() - 0.5) * 2;
    const jy = cfg.jitter * w * (rnd() - 0.5) * 2;
    out.push({ x: lerp(a.x, b.x, u) + jx, y: lerp(a.y, b.y, u) + jy, r: w / 2, alpha: opacity * (0.3 + 0.7 * p) });
    s += Math.max(MIN_STEP, cfg.spacing * w);
  }
  return out;
}
