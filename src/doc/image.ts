// Images on a page (pasted, dropped or inserted). Like shapes, an image is kept as a stroke
// with its geometry attached (`Stroke.image`): the stroke's raw samples run around its
// outline, so the lasso, moving, undo, the page map and saving work on images as on ink.
// The picture itself is a file next to the note (`asset`, see notes/paths.ts).
import type { RawSample, Vec } from "../engine/types";
import { rotateAbout, shapePen } from "./shapes";
import type { Stroke } from "./types";

export interface ImageGeom {
  /** File name in the note's assets folder. */
  asset: string;
  mime: string;
  /** Opposite corners of the box before turning. */
  a: Vec;
  b: Vec;
  /** Turn about the box's centre, radians. */
  rot: number;
  flipX: boolean;
  flipY: boolean;
}

/** The four corners as placed: top-left, top-right, bottom-right, bottom-left (before turning). */
export function imageCorners(g: ImageGeom): Vec[] {
  const x0 = Math.min(g.a.x, g.b.x), y0 = Math.min(g.a.y, g.b.y), x1 = Math.max(g.a.x, g.b.x), y1 = Math.max(g.a.y, g.b.y);
  const c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }].map((p) => rotateAbout(p, c, g.rot));
}

/** The outline, closed, a sample about every 2 units. */
export function imageRaw(g: ImageGeom): RawSample[] {
  const c = imageCorners(g);
  const ring = [...c, c[0]!];
  const pts: Vec[] = [ring[0]!];
  for (let i = 1; i < ring.length; i++) {
    const p = ring[i - 1]!, q = ring[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 2));
    for (let j = 1; j <= n; j++) pts.push({ x: p.x + ((q.x - p.x) * j) / n, y: p.y + ((q.y - p.y) * j) / n });
  }
  return pts.map((p, i) => ({ x: p.x, y: p.y, p: 0.5, t: i * 8 }));
}

export function imageStroke(id: string, g: ImageGeom, seed = 1): Stroke {
  return { id, raw: imageRaw(g), pen: shapePen("carbon", 1), seed, image: g };
}

/** An image of w×h pixels placed centred on `centre`, shrunk (never grown) to at most maxW wide. */
export function imageAt(asset: string, mime: string, w: number, h: number, centre: Vec, maxW: number): ImageGeom {
  const k = Math.min(1, maxW / Math.max(1, w));
  const hw = (w * k) / 2, hh = (h * k) / 2;
  return { asset, mime, a: { x: centre.x - hw, y: centre.y - hh }, b: { x: centre.x + hw, y: centre.y + hh }, rot: 0, flipX: false, flipY: false };
}

/** Image geometry read from a file, or null. */
export function parseImage(v: unknown): ImageGeom | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  const pt = (x: unknown): Vec | null =>
    Array.isArray(x) && x.length === 2 && x.every((n) => typeof n === "number" && Number.isFinite(n)) ? { x: x[0] as number, y: x[1] as number } : null;
  const a = pt(o.a), b = pt(o.b);
  if (typeof o.asset !== "string" || !o.asset || !a || !b) return null;
  return {
    asset: o.asset,
    mime: typeof o.mime === "string" ? o.mime : "image/png",
    a,
    b,
    rot: typeof o.rot === "number" && Number.isFinite(o.rot) ? o.rot : 0,
    flipX: o.flipX === true,
    flipY: o.flipY === true,
  };
}

/** Images and axes are objects: the pixel eraser leaves them whole. */
export function isObject(s: Stroke): boolean {
  return !!s.image || s.shape?.kind === "axes";
}
