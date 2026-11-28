// Synthetic pen strokes for tests. Deterministic for a given seed.
import { mulberry32 } from "../random";
import type { RawSample, Vec } from "../types";
import { distanceToSegment } from "../vec";

export { distanceToSegment };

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

const TAU = Math.PI * 2;

/** An i-dot: a few samples jiggling about one point (about 3 units across). */
export function dot(n: number, seed = 3): RawSample[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: n }, (_, i) => ({ x: 50 + (rnd() * 2 - 1) * 1.5, y: 50 + (rnd() * 2 - 1) * 1.5, p: 0.5, t: i * TABLET_DT }));
}

/** One turn of a circle of radius r, starting at its rightmost point. */
export function smallLoop(r: number, n: number, jitter = 0, seed = 5): RawSample[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / (n - 1)) * TAU;
    return { x: 100 + r * Math.cos(a) + (rnd() * 2 - 1) * jitter, y: 100 + r * Math.sin(a) + (rnd() * 2 - 1) * jitter, p: 0.5, t: i * TABLET_DT };
  });
}

/** A V: down one arm to the vertex at (0, 0), back up the other; `angleDeg` between the arms. */
export function corner(angleDeg: number, arm: number, n: number, jitter = 0, seed = 6): RawSample[] {
  const half = (angleDeg / 2) * (Math.PI / 180);
  const a: [number, number] = [-Math.sin(half) * arm, -Math.cos(half) * arm];
  const b: [number, number] = [Math.sin(half) * arm, -Math.cos(half) * arm];
  const first = line(a, [0, 0], Math.ceil(n / 2), { jitter, seed });
  const second = line([0, 0], b, Math.ceil(n / 2), { jitter, seed: seed + 1 }).slice(1);
  const t0 = first[first.length - 1]!.t;
  return [...first, ...second.map((s) => ({ ...s, t: s.t + t0 }))];
}

/**
 * A stroke with a little hook (hookLen long, turned hookAngleDeg from the stroke) at one or both
 * ends. Hooks are made as the pen lands or lifts, so they are light (`hookP`); pass the stroke's
 * own pressure for a deliberate mark such as the flag of a 1.
 */
export function hooked(base: RawSample[], hookLen: number, hookAngleDeg: number, at: "start" | "end" | "both", hookP = 0.15): RawSample[] {
  const hook = (from: RawSample, dir: Vec, t0: number, dt: number): RawSample[] => {
    const turn = hookAngleDeg * (Math.PI / 180);
    const d = { x: dir.x * Math.cos(turn) - dir.y * Math.sin(turn), y: dir.x * Math.sin(turn) + dir.y * Math.cos(turn) };
    const n = Math.max(2, Math.round(hookLen / 0.8));
    return Array.from({ length: n }, (_, k) => ({ x: from.x + d.x * hookLen * ((k + 1) / n), y: from.y + d.y * hookLen * ((k + 1) / n), p: hookP, t: t0 + dt * (k + 1) }));
  };
  const unit = (a: Vec, b: Vec): Vec => {
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  };
  let out = base.map((s) => ({ ...s }));
  if (at !== "start") {
    const last = out[out.length - 1]!;
    out = out.concat(hook(last, unit(out[out.length - 6]!, last), last.t, TABLET_DT));
  }
  if (at !== "end") {
    const first = out[0]!;
    const pre = hook(first, unit(out[5]!, first), 0, TABLET_DT).reverse();
    const shift = pre.length * TABLET_DT;
    out = pre.map((s, i) => ({ ...s, t: i * TABLET_DT })).concat(out.map((s) => ({ ...s, t: s.t + shift })));
  }
  return out;
}

/** A circle of radius r that stops gapDeg short of closing. */
export function nearlyClosed(r: number, gapDeg: number, n: number): RawSample[] {
  const span = TAU - gapDeg * (Math.PI / 180);
  return Array.from({ length: n }, (_, i) => {
    const a = (i / (n - 1)) * span;
    return { x: 100 + r * Math.cos(a), y: 100 + r * Math.sin(a), p: 0.5, t: i * TABLET_DT };
  });
}

/** A slow straight line drawn with a shaky hand. */
export function shaky(len: number, n: number, jitter: number, seed = 8): RawSample[] {
  return line([0, 0], [len, 0], n, { jitter, seed, dtMs: 12 });
}
