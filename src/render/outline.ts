// Centreline with widths -> filled polygons. Pure geometry, no canvas.
import type { StrokePoint, Vec } from "../engine/types";
import { dedupe } from "../engine/vec";

/** Flat [x0, y0, x1, y1, ...]; closed implicitly. */
export type Polygon = number[];

const CAP_SEGMENTS = 8;
const DOT_SEGMENTS = 16;

/** Fountain-pen nib: thin when moving along the nib angle, full width across it. */
export function applyNib(pts: StrokePoint[], nib: { angle: number; ratio: number }): StrokePoint[] {
  if (pts.length < 2) return pts.map((q) => ({ ...q }));
  const a = (nib.angle * Math.PI) / 180;
  return pts.map((q, i) => {
    const prev = pts[Math.max(0, i - 1)]!;
    const next = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = next.x - prev.x, dy = next.y - prev.y;
    if (dx === 0 && dy === 0) return { ...q };
    const dir = Math.atan2(dy, dx);
    return { ...q, w: q.w * (nib.ratio + (1 - nib.ratio) * Math.abs(Math.sin(dir - a))) };
  });
}

/**
 * Outline polygons for a stroke. The stroke is split wherever it turns by 90 degrees or more
 * (a hairpin would otherwise pinch or spike); each run is outlined with its own caps, so draw
 * all polygons in one path with nonzero fill.
 */
export function outline(input: StrokePoint[], cap: "round" | "flat"): Polygon[] {
  const pts = dedupe(input);
  if (pts.length === 0) return [];
  if (pts.length === 1) return [circle(pts[0]!, Math.max(pts[0]!.w / 2, 0.5))];
  // Only the real stroke ends get the pen's cap; joins at sharp turns are always round,
  // otherwise flat caps leave a notch on the outside of every reversal.
  const runs = splitAtSharpTurns(pts);
  return runs.map((run, i) => outlineRun(run, i === 0 ? cap : "round", i === runs.length - 1 ? cap : "round"));
}

function circle(c: Vec, r: number): Polygon {
  const out: Polygon = [];
  for (let k = 0; k < DOT_SEGMENTS; k++) {
    const a = (2 * Math.PI * k) / DOT_SEGMENTS;
    out.push(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
  }
  return out;
}

function splitAtSharpTurns(pts: StrokePoint[]): StrokePoint[][] {
  const runs: StrokePoint[][] = [];
  let run: StrokePoint[] = [pts[0]!];
  for (let i = 1; i < pts.length; i++) {
    run.push(pts[i]!);
    const next = pts[i + 1];
    if (!next) break;
    const a = pts[i - 1]!, b = pts[i]!;
    const dot = (b.x - a.x) * (next.x - b.x) + (b.y - a.y) * (next.y - b.y);
    if (dot <= 0) {
      runs.push(run);
      run = [b];
    }
  }
  runs.push(run);
  return runs;
}

function unitNormal(from: Vec, to: Vec): Vec {
  const dx = to.x - from.x, dy = to.y - from.y;
  const l = Math.hypot(dx, dy);
  return { x: -dy / l, y: dx / l };
}

function outlineRun(run: StrokePoint[], startCap: "round" | "flat", endCap: "round" | "flat"): Polygon {
  const n = run.length;
  const normals: Vec[] = run.map((_, i) => {
    const prev = run[Math.max(0, i - 1)]!;
    const next = run[Math.min(n - 1, i + 1)]!;
    if (prev.x === next.x && prev.y === next.y) return unitNormal(run[Math.max(0, i - 1)]!, run[i]!);
    return unitNormal(prev, next);
  });

  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = run[i]!, nm = normals[i]!, r = p.w / 2;
    left.push(p.x + nm.x * r, p.y + nm.y * r);
    right.push(p.x - nm.x * r, p.y - nm.y * r);
  }

  const poly: Polygon = [...left];
  if (endCap === "round") poly.push(...capArc(run[n - 1]!, normals[n - 1]!));
  for (let i = n - 1; i >= 0; i--) poly.push(right[2 * i]!, right[2 * i + 1]!);
  if (startCap === "round") poly.push(...capArc(run[0]!, { x: -normals[0]!.x, y: -normals[0]!.y }));
  return poly;
}

/** Intermediate points of a half circle starting at `from` (a unit normal) and sweeping clockwise by pi. */
function capArc(c: StrokePoint, from: Vec): number[] {
  const r = c.w / 2;
  const a0 = Math.atan2(from.y, from.x);
  const out: number[] = [];
  for (let k = 1; k < CAP_SEGMENTS; k++) {
    const a = a0 - (Math.PI * k) / CAP_SEGMENTS;
    out.push(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
  }
  return out;
}
