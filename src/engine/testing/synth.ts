// Synthetic pen strokes for tests. Deterministic for a given seed.
import { mulberry32 } from "../random";
import type { RawSample, Vec } from "../types";

const TABLET_DT = 1000 / 266;

interface SynthOpts {
  jitter?: number;
  seed?: number;
  dtMs?: number;
  p?: number | ((u: number) => number);
}

function pressureAt(p: SynthOpts["p"], u: number): number {
  if (typeof p === "function") return p(u);
  return p ?? 0.5;
}

export function line(from: [number, number], to: [number, number], n: number, opts: SynthOpts = {}): RawSample[] {
  const rnd = mulberry32(opts.seed ?? 1);
  const j = opts.jitter ?? 0;
  const dt = opts.dtMs ?? TABLET_DT;
  const out: RawSample[] = [];
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : i / (n - 1);
    out.push({
      x: from[0] + (to[0] - from[0]) * u + (rnd() * 2 - 1) * j,
      y: from[1] + (to[1] - from[1]) * u + (rnd() * 2 - 1) * j,
      p: pressureAt(opts.p, u),
      t: i * dt,
    });
  }
  return out;
}

export function wave(n: number, opts: { amp?: number; length?: number; jitter?: number; seed?: number; dtMs?: number } = {}): RawSample[] {
  const rnd = mulberry32(opts.seed ?? 1);
  const amp = opts.amp ?? 20;
  const len = opts.length ?? 400;
  const j = opts.jitter ?? 0;
  const dt = opts.dtMs ?? TABLET_DT;
  const out: RawSample[] = [];
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : i / (n - 1);
    out.push({
      x: u * len + (rnd() * 2 - 1) * j,
      y: Math.sin(u * Math.PI * 6) * amp + (rnd() * 2 - 1) * j,
      p: 0.3 + 0.6 * Math.abs(Math.sin(u * Math.PI * 3)),
      t: i * dt,
    });
  }
  return out;
}

/** Right 100 units, then straight back left along a line 1 unit lower. */
export function hairpin(n: number): RawSample[] {
  const half = Math.max(2, Math.floor(n / 2));
  const out = line([0, 0], [100, 0], half, { p: 0.6 });
  const back = line([100, 1], [0, 1], half, { p: 0.6 });
  const t0 = out[out.length - 1]!.t;
  for (const s of back) out.push({ ...s, t: s.t + t0 + TABLET_DT });
  return out;
}

export function distanceToSegment(pt: Vec, a: Vec, b: Vec): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const u = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / len2));
  return Math.hypot(pt.x - (a.x + dx * u), pt.y - (a.y + dy * u));
}

/** Smallest distance from `pt` to the polyline `pts`. */
export function distanceToPolyline(pt: Vec, pts: Vec[]): number {
  if (pts.length === 1) return Math.hypot(pt.x - pts[0]!.x, pt.y - pts[0]!.y);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) best = Math.min(best, distanceToSegment(pt, pts[i - 1]!, pts[i]!));
  return best;
}

export function hasNaN(objs: object[]): boolean {
  return objs.some((o) => Object.values(o).some((v) => typeof v === "number" && !Number.isFinite(v)));
}
