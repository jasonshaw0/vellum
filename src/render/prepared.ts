// Strokes ready to paint: geometry plus a Path2D (or pencil stamps) built once,
// so committed strokes are not rebuilt on every redraw. DOM-dependent.
import { axesBounds, axesGeometry, type AxesText } from "../doc/axes";
import { imageCorners, type ImageGeom } from "../doc/image";
import { shapeLines, TINT_ALPHA, type Shape } from "../doc/shapes";
import { COLORS, FONTS } from "../styles/tokens";
import { assets } from "./assets";
import { bboxOf, buildStroke } from "../engine/pipeline";
import { mulberry32 } from "../engine/random";
import type { RawSample, StrokeGeometry } from "../engine/types";
import { resolveInk } from "../ink/inks";
import type { PenPreset } from "../pens/types";
import type { Theme } from "../styles/tokens";
import { applyNib, outline, type Polygon } from "./outline";
import { placeStamps, type Stamp } from "./stamp";

export interface PreparedStroke {
  id: string;
  geom: StrokeGeometry;
  pen: PenPreset;
  seed: number;
  path?: Path2D;
  stamps?: Stamp[];
  /** A shape: an even line along `line`, and a light wash inside `fill` when it is tinted. */
  shape?: { line: Path2D; fill?: Path2D; axes?: PreparedAxes };
  /** An image: drawn from its file at its box. */
  image?: { geom: ImageGeom };
  /** An image's outline: the stroke eraser takes it only from inside (doc/hit.ts). */
  poly?: { x: number; y: number }[];
}

/** Axes: their lines in the ink, the grid lighter, and the labels. */
export interface PreparedAxes {
  grid?: Path2D;
  minor?: Path2D;
  texts: AxesText[];
}
/** How strong the grid is against the axes' own lines. */
const GRID_ALPHA = 0.32;
const MINOR_ALPHA = 0.16;

export function prepareGeometry(geom: StrokeGeometry, pen: PenPreset, seed: number, id = ""): PreparedStroke {
  const out: PreparedStroke = { id, geom, pen, seed };
  if (geom.points.length === 0) return out;
  switch (pen.renderer) {
    case "outline":
      out.path = toPath(outline(geom.points, "round"));
      break;
    case "nib":
      out.path = toPath(outline(applyNib(geom.points, pen.nib), "round"));
      break;
    case "marker":
      out.path = toPath(outline(geom.points, "flat"));
      break;
    case "stamp":
      out.stamps = placeStamps(geom.points, pen.stamp, pen.opacity, seed);
      break;
  }
  return out;
}

export function prepareStroke(s: { raw: RawSample[]; pen: PenPreset; seed: number; id?: string; shape?: Shape; hand?: number; image?: ImageGeom }, final: boolean): PreparedStroke {
  if (s.image) {
    const points = s.raw.map((q) => ({ ...q, w: 1 }));
    return { id: s.id ?? "", geom: { points, bbox: bboxOf(points) }, pen: s.pen, seed: s.seed, image: { geom: s.image }, poly: imageCorners(s.image) };
  }
  if (s.shape) return prepareShape(s.shape, s.raw, s.pen, s.seed, s.id ?? "");
  return prepareGeometry(buildStroke(s.raw, s.pen, { final, hand: s.hand }), s.pen, s.seed, s.id ?? "");
}

/** A shape, drawn from its geometry (crisp at any zoom); its outline samples serve hit tests. */
function prepareShape(shape: Shape, raw: RawSample[], pen: PenPreset, seed: number, id: string): PreparedStroke {
  const points = raw.map((q) => ({ ...q, w: pen.size }));
  if (shape.kind === "axes") return prepareAxes(shape, points, pen, seed, id);
  const line = new Path2D();
  for (const part of shapeLines(shape, pen.size)) {
    line.moveTo(part[0]!.x, part[0]!.y);
    for (const q of part.slice(1)) line.lineTo(q.x, q.y);
  }
  let fill: Path2D | undefined;
  if (shape.fill === "tint" && (shape.kind === "rect" || shape.kind === "ellipse")) {
    fill = new Path2D();
    const part = shapeLines(shape, pen.size)[0]!;
    fill.moveTo(part[0]!.x, part[0]!.y);
    for (const q of part.slice(1)) fill.lineTo(q.x, q.y);
    fill.closePath();
  }
  return { id, geom: { points, bbox: bboxOf(points) }, pen, seed, shape: { line, fill } };
}

/** Axes, drawn from their geometry: the lines and labels at their place on the page. Hit tests use the box outline. */
function prepareAxes(shape: Shape, points: PreparedStroke["geom"]["points"], pen: PenPreset, seed: number, id: string): PreparedStroke {
  const g = axesGeometry(shape, pen.size);
  const line = new Path2D(), grid = new Path2D(), minor = new Path2D();
  let hasGrid = false, hasMinor = false;
  for (const l of g.lines) {
    const path = l.kind === "grid" ? grid : l.kind === "minor" ? minor : line;
    if (l.kind === "grid") hasGrid = true;
    if (l.kind === "minor") hasMinor = true;
    path.moveTo(l.pts[0]!.x, l.pts[0]!.y);
    for (const q of l.pts.slice(1)) path.lineTo(q.x, q.y);
  }
  const axes: PreparedAxes = { texts: g.texts, ...(hasGrid ? { grid } : {}), ...(hasMinor ? { minor } : {}) };
  return { id, geom: { points, bbox: axesBounds(shape, pen.size, g) }, pen, seed, shape: { line, axes } };
}

function paintAxes(ctx: CanvasRenderingContext2D, a: PreparedAxes, size: number, alpha: number): void {
  ctx.lineWidth = Math.max(0.75, size * 0.5);
  if (a.minor) {
    ctx.globalAlpha = MINOR_ALPHA * alpha;
    ctx.stroke(a.minor);
  }
  if (a.grid) {
    ctx.globalAlpha = GRID_ALPHA * alpha;
    ctx.stroke(a.grid);
  }
}

/** Labels in the ink; over a grid, each sits on a little paper so the lines don't cross it. */
function paintAxesText(ctx: CanvasRenderingContext2D, a: PreparedAxes, color: string, paper: string, alpha: number): void {
  ctx.fillStyle = color;
  ctx.strokeStyle = paper;
  ctx.lineWidth = 4;
  ctx.globalAlpha = alpha;
  const halo = !!(a.grid || a.minor);
  for (const t of a.texts) {
    ctx.font = `400 ${t.size}px ${FONTS.ui}`;
    ctx.textAlign = t.align;
    ctx.textBaseline = t.baseline;
    if (halo) ctx.strokeText(t.text, t.at.x, t.at.y);
    ctx.fillText(t.text, t.at.x, t.at.y);
  }
}

/**
 * Paints one stroke in the theme's shade of its ink. `alpha` multiplies the pen's opacity
 * (used to fade strokes about to be erased or moved).
 */
export function paintPrepared(ctx: CanvasRenderingContext2D, p: PreparedStroke, theme: Theme, alpha = 1): void {
  if (p.image) return paintImage(ctx, p.image.geom, theme, alpha);
  if (!p.path && !p.stamps && !p.shape) return;
  const color = resolveInk(p.pen.ink, theme);
  ctx.save();
  if (p.shape) {
    if (p.shape.fill) {
      ctx.fillStyle = color;
      ctx.globalAlpha = TINT_ALPHA * alpha;
      ctx.fill(p.shape.fill);
    }
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (p.shape.axes) paintAxes(ctx, p.shape.axes, p.pen.size, p.pen.opacity * alpha);
    ctx.globalAlpha = p.pen.opacity * alpha;
    ctx.lineWidth = p.pen.size;
    ctx.stroke(p.shape.line);
    if (p.shape.axes) paintAxesText(ctx, p.shape.axes, color, COLORS[theme].paper, p.pen.opacity * alpha);
  } else if (p.path) {
    ctx.fillStyle = color;
    ctx.globalAlpha = p.pen.opacity * alpha;
    // One path for the whole stroke, so self-overlaps stay one even tint.
    ctx.fill(p.path, "nonzero");
  } else if (p.stamps) {
    ctx.fillStyle = ctx.createPattern(grainTile(color, p.pen.stamp.grain), "repeat") ?? color;
    for (const s of p.stamps) {
      ctx.globalAlpha = s.alpha * alpha;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** An image in its box: turned, mirrored; a quiet placeholder until its file is loaded. */
function paintImage(ctx: CanvasRenderingContext2D, g: ImageGeom, theme: Theme, alpha: number): void {
  const w = Math.abs(g.b.x - g.a.x), h = Math.abs(g.b.y - g.a.y);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate((g.a.x + g.b.x) / 2, (g.a.y + g.b.y) / 2);
  ctx.rotate(g.rot);
  ctx.scale(g.flipX ? -1 : 1, g.flipY ? -1 : 1);
  const img = assets.get(g.asset, g.mime);
  if (img) ctx.drawImage(img, -w / 2, -h / 2, w, h);
  else {
    ctx.fillStyle = COLORS[theme]["paper-shade"];
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = COLORS[theme].line;
    ctx.lineWidth = 1;
    ctx.strokeRect(-w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

/** Pictures first, then highlighter washes, then ink; each group in the order written. */
export function paintOrder(list: readonly PreparedStroke[]): PreparedStroke[] {
  return [...list.filter((p) => p.image), ...list.filter((p) => !p.image && p.pen.layer === "under"), ...list.filter((p) => !p.image && p.pen.layer !== "under")];
}

/** Paints strokes in paint order (pictures, then highlights, then ink), so ink always sits on top. */
export function paintStrokes(ctx: CanvasRenderingContext2D, list: readonly PreparedStroke[], theme: Theme, fade?: ReadonlySet<string>, fadeAlpha = 0.25): void {
  for (const p of paintOrder(list)) paintPrepared(ctx, p, theme, fade?.has(p.id) ? fadeAlpha : 1);
}

function toPath(polys: Polygon[]): Path2D {
  const path = new Path2D();
  for (const poly of polys) {
    path.moveTo(poly[0]!, poly[1]!);
    for (let i = 2; i < poly.length; i += 2) path.lineTo(poly[i]!, poly[i + 1]!);
    path.closePath();
  }
  return path;
}

const TILE = 64;
const tiles = new Map<string, HTMLCanvasElement>();

/** A 64x64 tile of the pen colour with random per-pixel transparency; cached per colour and grain. */
function grainTile(color: string, grain: number): HTMLCanvasElement {
  const key = `${color}|${grain.toFixed(2)}`;
  const cached = tiles.get(key);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const tctx = c.getContext("2d")!;
  const img = tctx.createImageData(TILE, TILE);
  const rnd = mulberry32(1);
  const r = parseInt(color.slice(1, 3), 16), g = parseInt(color.slice(3, 5), 16), b = parseInt(color.slice(5, 7), 16);
  for (let i = 0; i < TILE * TILE; i++) {
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = g;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = Math.round(255 * (1 - grain * rnd()));
  }
  tctx.putImageData(img, 0, 0);
  tiles.set(key, c);
  return c;
}

/** Committed strokes keyed by id; rebuilt only when the stroke object's raw or pen changes. */
export class StrokeCache {
  #entries = new Map<string, { raw: RawSample[]; pen: PenPreset; prepared: PreparedStroke }>();

  constructor(private readonly prepare: typeof prepareStroke = prepareStroke) {}

  get(s: { id: string; raw: RawSample[]; pen: PenPreset; seed: number; shape?: Shape; hand?: number }): PreparedStroke {
    const e = this.#entries.get(s.id);
    if (e && e.raw === s.raw && e.pen === s.pen) return e.prepared;
    const prepared = this.prepare(s, true);
    this.#entries.set(s.id, { raw: s.raw, pen: s.pen, prepared });
    return prepared;
  }

  prune(liveIds: Set<string>): void {
    for (const id of this.#entries.keys()) if (!liveIds.has(id)) this.#entries.delete(id);
  }
}
