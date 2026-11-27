// Strokes ready to paint: geometry plus a Path2D (or pencil stamps) built once,
// so committed strokes are not rebuilt on every redraw. DOM-dependent.
import { buildStroke } from "../engine/pipeline";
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
}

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

export function prepareStroke(s: { raw: RawSample[]; pen: PenPreset; seed: number; id?: string }, final: boolean): PreparedStroke {
  return prepareGeometry(buildStroke(s.raw, s.pen, { final }), s.pen, s.seed, s.id ?? "");
}

/**
 * Paints one stroke in the theme's shade of its ink. `alpha` multiplies the pen's opacity
 * (used to fade strokes about to be erased or moved).
 */
export function paintPrepared(ctx: CanvasRenderingContext2D, p: PreparedStroke, theme: Theme, alpha = 1): void {
  if (!p.path && !p.stamps) return;
  const color = resolveInk(p.pen.ink, theme);
  ctx.save();
  if (p.path) {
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

/**
 * Paints strokes in two passes: the "under" layer (highlighter washes) first, then ink,
 * so ink always sits on top of a highlight whatever order they were drawn in.
 */
export function paintStrokes(ctx: CanvasRenderingContext2D, list: readonly PreparedStroke[], theme: Theme, fade?: ReadonlySet<string>, fadeAlpha = 0.25): void {
  for (const layer of ["under", "ink"] as const) {
    for (const p of list) if (p.pen.layer === layer) paintPrepared(ctx, p, theme, fade?.has(p.id) ? fadeAlpha : 1);
  }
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

  get(s: { id: string; raw: RawSample[]; pen: PenPreset; seed: number }): PreparedStroke {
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
