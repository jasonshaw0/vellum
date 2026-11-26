// Paints stroke geometry onto a 2D canvas. The only DOM-dependent renderer file.
import { mulberry32 } from "../engine/random";
import type { StrokeGeometry } from "../engine/types";
import type { PenPreset } from "../pens/types";
import { applyNib, outline, type Polygon } from "./outline";
import { placeStamps } from "./stamp";

export function drawStroke(ctx: CanvasRenderingContext2D, g: StrokeGeometry, pen: PenPreset, seed: number): void {
  if (g.points.length === 0) return;
  ctx.save();
  ctx.fillStyle = pen.color;
  ctx.globalAlpha = pen.opacity;
  ctx.globalCompositeOperation = pen.blend;
  switch (pen.renderer) {
    case "outline":
      ctx.fill(toPath(outline(g.points, "round")), "nonzero");
      break;
    case "nib":
      ctx.fill(toPath(outline(applyNib(g.points, pen.nib), "round")), "nonzero");
      break;
    case "marker":
      // One path for the whole stroke, so self-overlaps stay one even tint.
      ctx.fill(toPath(outline(g.points, "flat")), "nonzero");
      break;
    case "stamp":
      drawStamps(ctx, g, pen, seed);
      break;
  }
  ctx.restore();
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

function drawStamps(ctx: CanvasRenderingContext2D, g: StrokeGeometry, pen: PenPreset, seed: number): void {
  const pattern = ctx.createPattern(grainTile(pen.color, pen.stamp.grain), "repeat");
  ctx.fillStyle = pattern ?? pen.color;
  for (const s of placeStamps(g.points, pen.stamp, pen.opacity, seed)) {
    ctx.globalAlpha = s.alpha;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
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
  const r = parseInt(color.slice(1, 3), 16), gr = parseInt(color.slice(3, 5), 16), b = parseInt(color.slice(5, 7), 16);
  for (let i = 0; i < TILE * TILE; i++) {
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = gr;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = Math.round(255 * (1 - grain * rnd()));
  }
  tctx.putImageData(img, 0, 0);
  tiles.set(key, c);
  return c;
}
