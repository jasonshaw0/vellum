// Moving, scaling, turning and flipping a selection: one similarity transform applied to
// strokes, shapes and images alike. Ink keeps its look in proportion (its width scales with
// it); shapes and images keep their geometry and are rebuilt from it; axes only move and
// grow, staying upright (their ranges are what they mean).
import type { RawSample, Vec } from "../engine/types";
import { imageRaw } from "./image";
import { shapeRaw, type Shape } from "./shapes";
import type { Stroke } from "./types";

export interface Transform {
  /** What scaling, turning and flipping are about. */
  pivot: Vec;
  /** Uniform scale (1 = same size). */
  scale: number;
  /** Turn, radians (y down: positive turns clockwise on screen). */
  rot: number;
  /** Mirror left-right / top-bottom about the pivot. */
  flipX: boolean;
  flipY: boolean;
  /** Then moved by this much. */
  dx: number;
  dy: number;
}

export const IDENTITY: Transform = Object.freeze({ pivot: { x: 0, y: 0 }, scale: 1, rot: 0, flipX: false, flipY: false, dx: 0, dy: 0 }) as Transform;

const isIdentity = (t: Transform) => t.scale === 1 && t.rot === 0 && !t.flipX && !t.flipY && t.dx === 0 && t.dy === 0;

/** Flip about the pivot, then scale and turn about it, then move. */
export function applyPoint(t: Transform, p: Vec): Vec {
  let x = p.x - t.pivot.x, y = p.y - t.pivot.y;
  if (t.flipX) x = -x;
  if (t.flipY) y = -y;
  x *= t.scale;
  y *= t.scale;
  const cos = Math.cos(t.rot), sin = Math.sin(t.rot);
  return { x: t.pivot.x + x * cos - y * sin + t.dx, y: t.pivot.y + x * sin + y * cos + t.dy };
}

/** A box (rect, ellipse, image, axes) through the transform: its centre moves, its size scales. */
function moveBox(t: Transform, a: Vec, b: Vec): { a: Vec; b: Vec } {
  const c = applyPoint(t, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const hw = (Math.abs(b.x - a.x) / 2) * t.scale, hh = (Math.abs(b.y - a.y) / 2) * t.scale;
  return { a: { x: c.x - hw, y: c.y - hh }, b: { x: c.x + hw, y: c.y + hh } };
}

/** A box's turn after the transform: a mirror reverses it, then the transform's turn adds on. */
function turn(t: Transform, rot: number): number {
  const mirrored = t.flipX !== t.flipY;
  const r = (mirrored ? -rot : rot) + t.rot;
  return Math.abs(r) < 1e-12 ? 0 : r;
}

function transformShape(t: Transform, s: Shape): Shape {
  if (s.kind === "line" || s.kind === "arrow") return { ...s, a: applyPoint(t, s.a), b: applyPoint(t, s.b) };
  const box = moveBox(t, s.a, s.b);
  if (s.kind === "axes") return { ...s, ...box };
  const rot = turn(t, s.rot ?? 0);
  const { rot: _, ...rest } = s;
  return rot ? { ...rest, ...box, rot } : { ...rest, ...box };
}

export function transformStrokes(strokes: readonly Stroke[], t: Transform): Stroke[] {
  if (isIdentity(t)) return [...strokes];
  return strokes.map((s): Stroke => {
    if (s.image) {
      const g = s.image;
      const image = { ...g, ...moveBox(t, g.a, g.b), rot: turn(t, g.rot), flipX: g.flipX !== t.flipX, flipY: g.flipY !== t.flipY };
      return { ...s, image, raw: imageRaw(image) };
    }
    const pen = { ...s.pen, size: s.pen.size * t.scale, taper: { start: s.pen.taper.start * t.scale, end: s.pen.taper.end * t.scale } };
    if (s.shape) {
      const shape = transformShape(t, s.shape);
      return { ...s, shape, pen, raw: shapeRaw(shape, pen.size) };
    }
    const raw = s.raw.map((q): RawSample => ({ ...q, ...applyPoint(t, q) }));
    return { ...s, raw, pen, ...(s.hand ? { hand: s.hand / t.scale } : {}) };
  });
}
