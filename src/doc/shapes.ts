// Shapes: lines, arrows, rectangles and ellipses drawn with the shape tool.
//
// A shape is kept as a stroke with its geometry attached (`Stroke.shape`): the stroke's raw
// samples run along the outline, so everything that works on ink (lasso, eraser, moving,
// undo, the page map, saving) works on shapes too, while the geometry keeps it crisp and
// editable by its handles. A pixel eraser cut turns the pieces into plain ink.
import { mmToUnits, unitsToMm } from "../engine/constants";
import { LINEAR } from "../engine/pressure";
import type { RawSample, Vec } from "../engine/types";
import { distanceToSegment } from "../engine/vec";
import type { InkRef } from "../ink/inks";
import type { PenPreset } from "../pens/types";
import { parseAxes, type Axes } from "./axes";
import type { Stroke } from "./types";

/** "axes": a box with Cartesian axes in it (doc/axes.ts); its outline is what hit tests and the lasso see. */
export type ShapeKind = "line" | "arrow" | "rect" | "ellipse" | "axes";
export type ShapeFill = "none" | "tint";
export const SHAPE_KINDS: readonly ShapeKind[] = ["line", "arrow", "rect", "ellipse", "axes"];
export const SHAPE_LABELS: Record<ShapeKind, string> = { line: "Line", arrow: "Arrow", rect: "Rectangle", ellipse: "Ellipse", axes: "Axes" };

export interface Shape {
  kind: ShapeKind;
  /** Line and arrow: from `a` to `b` (the arrowhead is at `b`). Rectangle and ellipse: opposite corners of the box. */
  a: Vec;
  b: Vec;
  /** "tint": a light wash of the ink inside a rectangle or ellipse. */
  fill: ShapeFill;
  /** Rectangle and ellipse: turned this far (radians) about the box's centre. */
  rot?: number;
  /** Axes: their ranges and marks. */
  axes?: Axes;
}

/** How strong the tint fill is. */
export const TINT_ALPHA = 0.16;
/** Angles snap every this many degrees (when close). */
export const SNAP_STEP_DEG = 15;
const SNAP_TOLERANCE_DEG = 4;
/** Shorter than this (page units) is a tap, not a shape. */
export const MIN_SHAPE = 4;

/** The pen a shape is drawn with: an even line in the shape's ink and width, nothing smoothed or tapered. */
export function shapePen(ink: InkRef, size: number): PenPreset {
  return {
    id: "builtin:shape",
    name: "Shape",
    builtin: true,
    look: "fineliner",
    renderer: "outline",
    ink,
    size,
    opacity: 1,
    stabiliser: { method: { kind: "none" }, catchUp: false },
    pressure: { curve: LINEAR, minWidthRatio: 1, speedInfluence: 0, smoothing: 0 },
    taper: { start: 0, end: 0 },
    cleanup: { strength: 0 },
    nib: { angle: 40, ratio: 0.25 },
    stamp: { spacing: 0.3, jitter: 0.15, grain: 0.6 },
    layer: "ink",
  } as PenPreset;
}

export const shapePenMm = (ink: InkRef, mm: number) => shapePen(ink, mmToUnits(mm));

const box = (s: Shape) => ({ x0: Math.min(s.a.x, s.b.x), y0: Math.min(s.a.y, s.b.y), x1: Math.max(s.a.x, s.b.x), y1: Math.max(s.a.y, s.b.y) });

/** `p` turned by `rot` radians about `c`. */
export function rotateAbout(p: Vec, c: Vec, rot: number): Vec {
  if (!rot) return p;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}
const centreOf = (s: Shape): Vec => ({ x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 });
/** A box shape's points in place: turned by its rot. */
const turned = (s: Shape, pts: Vec[]): Vec[] => (s.rot ? pts.map((p) => rotateAbout(p, centreOf(s), s.rot!)) : pts);

/** The arrowhead's two barbs, at `b`. */
export function arrowHead(s: Shape, size: number): [Vec, Vec] {
  const len = Math.max(12, 5 * size);
  const ang = Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x);
  const spread = (28 * Math.PI) / 180;
  const at = (d: number): Vec => ({ x: s.b.x - len * Math.cos(ang + d), y: s.b.y - len * Math.sin(ang + d) });
  return [at(spread), at(-spread)];
}

/** The shape as polylines (closed ones repeat their first point). */
export function shapeLines(s: Shape, size: number): Vec[][] {
  switch (s.kind) {
    case "line":
      return [[s.a, s.b]];
    case "arrow": {
      const [h1, h2] = arrowHead(s, size);
      return [[s.a, s.b], [h1, s.b, h2]];
    }
    case "rect":
    case "axes": {
      const { x0, y0, x1, y1 } = box(s);
      return [turned(s, [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }])];
    }
    case "ellipse": {
      const { x0, y0, x1, y1 } = box(s);
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
      const n = Math.max(24, Math.min(160, Math.round((rx + ry) / 2)));
      return [turned(s, Array.from({ length: n + 1 }, (_, i) => ({ x: cx + rx * Math.cos((i / n) * 2 * Math.PI), y: cy + ry * Math.sin((i / n) * 2 * Math.PI) })))];
    }
  }
}

/** Samples every ~2 units along the outline, one path through every part (for hit tests and the eraser). */
export function shapeRaw(s: Shape, size: number): RawSample[] {
  const parts = shapeLines(s, size);
  const pts: Vec[] = [];
  const add = (line: Vec[]) => {
    for (let i = 0; i < line.length; i++) {
      const q = line[i]!;
      if (i === 0) {
        pts.push(q);
        continue;
      }
      const p = line[i - 1]!;
      const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 2));
      for (let j = 1; j <= n; j++) pts.push({ x: p.x + ((q.x - p.x) * j) / n, y: p.y + ((q.y - p.y) * j) / n });
    }
  };
  add(parts[0]!);
  // An arrowhead joins the shaft at its tip: tip → barb, back to the tip → other barb.
  if (s.kind === "arrow") {
    const [h1, tip, h2] = parts[1]!;
    add([tip!, h1!, tip!, h2!]);
  }
  return pts.map((p, i) => ({ x: p.x, y: p.y, p: 0.5, t: i * 8 }));
}

/** A shape as a stroke with its own pen (ink and width). */
export function shapeStroke(id: string, s: Shape, pen: PenPreset, seed = 1): Stroke {
  return { id, raw: shapeRaw(s, pen.size), pen, seed, shape: s };
}

/** The handles that reshape it: the two ends of a line, the four corners of a box. */
export function shapeHandles(s: Shape): Vec[] {
  if (s.kind === "line" || s.kind === "arrow") return [s.a, s.b];
  const { x0, y0, x1, y1 } = box(s);
  return turned(s, [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]);
}

/** The shape with handle `i` moved to `p` (a box's opposite corner stays put). */
export function moveHandle(s: Shape, i: number, p: Vec): Shape {
  if (s.kind === "line" || s.kind === "arrow") return i === 0 ? { ...s, a: p } : { ...s, b: p };
  const h = shapeHandles(s);
  const opposite = h[(i + 2) % 4]!;
  if (!s.rot) return { ...s, a: opposite, b: p };
  // Turned: work in the box's own frame (anchored at the opposite corner), then put the new
  // box back so that corner stays where it is.
  const local = rotateAbout(p, opposite, -s.rot);
  const mid = { x: (opposite.x + local.x) / 2, y: (opposite.y + local.y) / 2 };
  const c = rotateAbout(mid, opposite, s.rot);
  return { ...s, a: { x: c.x + opposite.x - mid.x, y: c.y + opposite.y - mid.y }, b: { x: c.x + local.x - mid.x, y: c.y + local.y - mid.y } };
}

export function translateShape(s: Shape, dx: number, dy: number): Shape {
  return { ...s, a: { x: s.a.x + dx, y: s.a.y + dy }, b: { x: s.b.x + dx, y: s.b.y + dy } };
}

/** Is `p` on the shape (within `tol` of its line), or inside a tinted box or ellipse? */
export function hitShape(s: Shape, size: number, p: Vec, tol: number): boolean {
  const reach = tol + size / 2;
  // Axes are picked anywhere in their box.
  if (s.kind === "axes") {
    const { x0, y0, x1, y1 } = box(s);
    return p.x >= x0 - reach && p.x <= x1 + reach && p.y >= y0 - reach && p.y <= y1 + reach;
  }
  for (const line of shapeLines(s, size)) {
    for (let i = 1; i < line.length; i++) if (distanceToSegment(p, line[i - 1]!, line[i]!) <= reach) return true;
  }
  if (s.fill === "tint" && (s.kind === "rect" || s.kind === "ellipse")) {
    p = s.rot ? rotateAbout(p, centreOf(s), -s.rot) : p;
    const { x0, y0, x1, y1 } = box(s);
    if (s.kind === "rect") return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
    const rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
    if (rx <= 0 || ry <= 0) return false;
    return ((p.x - x0 - rx) / rx) ** 2 + ((p.y - y0 - ry) / ry) ** 2 <= 1;
  }
  return false;
}

/**
 * Where the far end goes while drawing: Shift makes a box square (and an ellipse a circle);
 * with snapping, a line's angle locks to every 15° when it is close. `snapped` is the angle
 * it locked to, in degrees (0 = right, counter-clockwise, as on paper).
 */
export function constrain(kind: ShapeKind, a: Vec, b: Vec, opts: { square: boolean; snapAngle: boolean }): { b: Vec; snapped: number | null } {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (kind === "rect" || kind === "ellipse" || kind === "axes") {
    if (!opts.square) return { b, snapped: null };
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    return { b: { x: a.x + Math.sign(dx || 1) * m, y: a.y + Math.sign(dy || 1) * m }, snapped: null };
  }
  const len = Math.hypot(dx, dy);
  if (len === 0) return { b, snapped: null };
  // Screen y points down; angles on paper go counter-clockwise.
  const deg = (Math.atan2(-dy, dx) * 180) / Math.PI;
  const step = opts.square ? 45 : SNAP_STEP_DEG;
  const near = Math.round(deg / step) * step;
  if (!opts.square && (!opts.snapAngle || Math.abs(near - deg) > SNAP_TOLERANCE_DEG)) return { b, snapped: null };
  const r = (near * Math.PI) / 180;
  return { b: { x: a.x + len * Math.cos(r), y: a.y - len * Math.sin(r) }, snapped: ((near % 360) + 360) % 360 };
}

/** The nearest of `points` within `radius` of `p`, if any. */
export function snapToPoint(p: Vec, points: readonly Vec[], radius: number): Vec | null {
  let best: Vec | null = null;
  let bestD = radius;
  for (const q of points) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bestD) [best, bestD] = [q, d];
  }
  return best;
}

/** Points other ink offers to snap to: stroke ends and shape handles. */
export function inkPoints(strokes: readonly Stroke[], skip?: string): Vec[] {
  const out: Vec[] = [];
  for (const s of strokes) {
    if (s.id === skip || s.raw.length === 0) continue;
    if (s.shape) out.push(...shapeHandles(s.shape));
    else out.push(s.raw[0]!, s.raw[s.raw.length - 1]!);
  }
  return out;
}

const mm = (u: number) => {
  const v = unitsToMm(u);
  return v >= 10 ? String(Math.round(v)) : (Math.round(v * 10) / 10).toString();
};

/** What the readout says while drawing: "31 mm" for a line, "40 × 25 mm" for a box. */
export function measure(s: Shape): string {
  if (s.kind === "line" || s.kind === "arrow") return `${mm(Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y))} mm`;
  const { x0, y0, x1, y1 } = box(s);
  return `${mm(x1 - x0)} × ${mm(y1 - y0)} mm`;
}

/** A shape read from a file, or null. */
export function parseShape(v: unknown): Shape | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const pt = (x: unknown): Vec | null =>
    Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === "number" && Number.isFinite(n)) ? { x: x[0] as number, y: x[1] as number } : null;
  const a = pt(o.a), b = pt(o.b);
  const kind = o.kind as ShapeKind;
  if (!SHAPE_KINDS.includes(kind) || !a || !b) return null;
  const rot = typeof o.rot === "number" && Number.isFinite(o.rot) && o.rot !== 0 && (kind === "rect" || kind === "ellipse") ? o.rot : undefined;
  const axes = kind === "axes" ? parseAxes(o.axes) : undefined;
  return { kind, a, b, fill: o.fill === "tint" ? "tint" : "none", ...(rot !== undefined ? { rot } : {}), ...(axes ? { axes } : {}) };
}
