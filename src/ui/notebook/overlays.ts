// Tool feedback painted over the page and the strip, in page units, in theme colours:
// the strip's frame on the page, the nib cursor, the lasso path, the eraser ring...
import type { Transform } from "../../doc/transform";
import { rotateHandleAt } from "./controller.svelte";
import type { Vec } from "../../engine/types";
import { paintPrepared, type PreparedStroke } from "../../render/prepared";
import { COLORS, type Theme } from "../../styles/tokens";
import type { ViewTransform } from "../../view/mapper";
import type { ZoomBox } from "../../view/zoomBox";

export interface OverlayState {
  theme: Theme;
  /** The paper's colour as painted (the cursor contrasts with it, whatever the theme). */
  paper: string;
  /** Which view the pen is over: its cursor is drawn there only. */
  hoverOn: "page" | "strip" | null;
  /** The dashed x-height line in the strip. */
  stripGuide: boolean;
  /** The picked shape's handles (page units). */
  handles: Vec[];
  box: ZoomBox;
  /** Pen position in page units while it is over where it writes. */
  hover: Vec | null;
  tool: string;
  eraserRadius: number;
  lassoPath: Vec[];
  /** The selection being moved, scaled or turned (its strokes are painted through this). */
  drag: Transform | null;
  /** The selection's frame and handles, with the lasso in hand. */
  frame: { corners: Vec[]; rotateHandle: Vec; centre: Vec } | null;
  moving: PreparedStroke[];
  pitch: number;
  advanceZone: number;
  cursor: "dot" | "ring" | "crosshair" | "none";
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Lasso path, eraser ring and the selection being dragged: drawn in every view. */
export function paintTools(ctx: CanvasRenderingContext2D, v: ViewTransform, s: OverlayState): void {
  const c = COLORS[s.theme];
  const px = 1 / v.scale;
  // A picked shape's handles: small rings in the selection colour.
  for (const h of s.handles) {
    ctx.beginPath();
    ctx.arc(h.x, h.y, 5.5 * px, 0, Math.PI * 2);
    ctx.fillStyle = s.paper;
    ctx.fill();
    ctx.lineWidth = 1.75 * px;
    ctx.strokeStyle = c.oxblood;
    ctx.stroke();
  }
  if (s.lassoPath.length > 1) {
    ctx.strokeStyle = c.oxblood;
    ctx.lineWidth = 1.5 * px;
    ctx.setLineDash([5 * px, 4 * px]);
    ctx.beginPath();
    ctx.moveTo(s.lassoPath[0]!.x, s.lassoPath[0]!.y);
    for (const p of s.lassoPath) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (s.tool === "eraser" && s.hover) {
    ctx.strokeStyle = c["ui-muted"];
    ctx.lineWidth = 1.5 * px;
    ctx.beginPath();
    ctx.arc(s.hover.x, s.hover.y, s.eraserRadius, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** The selection: its strokes as they move, then its frame, four corner handles and the turn handle. */
export function paintSelection(ctx: CanvasRenderingContext2D, v: ViewTransform, s: OverlayState): void {
  const d = s.drag;
  if (d) {
    ctx.save();
    ctx.translate(d.pivot.x + d.dx, d.pivot.y + d.dy);
    ctx.rotate(d.rot);
    ctx.scale(d.scale * (d.flipX ? -1 : 1), d.scale * (d.flipY ? -1 : 1));
    ctx.translate(-d.pivot.x, -d.pivot.y);
    for (const p of s.moving) paintPrepared(ctx, p, s.theme);
    ctx.restore();
  }
  const f = s.frame;
  if (!f) return;
  const c = COLORS[s.theme];
  const px = 1 / v.scale;
  const [tl, tr] = f.corners;
  // A fixed stem on screen in this view (the strip magnifies, the page doesn't).
  const handle = rotateHandleAt(f, v.scale);
  ctx.save();
  ctx.strokeStyle = c.oxblood;
  ctx.lineWidth = 1.25 * px;
  ctx.setLineDash([5 * px, 4 * px]);
  ctx.beginPath();
  f.corners.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  // The stem up to the turn handle, from the middle of the top edge.
  ctx.beginPath();
  ctx.moveTo((tl!.x + tr!.x) / 2, (tl!.y + tr!.y) / 2);
  ctx.lineTo(handle.x, handle.y);
  ctx.stroke();
  ctx.lineWidth = 1.5 * px;
  ctx.fillStyle = s.paper;
  ctx.beginPath();
  ctx.arc(handle.x, handle.y, 6 * px, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Square corner handles (scale evenly).
  const h = 5 * px;
  for (const p of f.corners) {
    ctx.beginPath();
    ctx.rect(p.x - h, p.y - h, 2 * h, 2 * h);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * The pen cursor, drawn where the pen is (the system cursor is hidden over the writing
 * area). Sizes are in screen pixels, so it stays small however far the strip magnifies.
 */
/** Dark or light, whichever shows on this paper. */
function cursorInk(paper: string): { ink: string; halo: string } {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(paper);
  const [r, g, b] = m ? [1, 2, 3].map((i) => parseInt(m[i]!, 16) / 255) : [1, 1, 1];
  const light = 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.5;
  return light ? { ink: COLORS.light["ui-ink"], halo: paper } : { ink: COLORS.dark["ui-ink"], halo: paper };
}

export function paintNib(ctx: CanvasRenderingContext2D, v: ViewTransform, s: OverlayState): void {
  if (!s.hover || s.tool === "eraser" || s.cursor === "none") return;
  const ci = cursorInk(s.paper);
  const c = { "ui-ink": ci.ink, "ui-muted": ci.ink };
  const px = 1 / v.scale;
  const { x, y } = s.hover;
  // A thin ring of paper colour keeps the cursor visible over ink too.
  ctx.save();
  ctx.strokeStyle = ci.halo;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 1.5 * px;
  ctx.beginPath();
  ctx.arc(x, y, (s.cursor === "dot" ? 2.75 : 2) * px, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  if (s.cursor === "dot") {
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = c["ui-ink"];
    ctx.beginPath();
    ctx.arc(x, y, 2 * px, 0, Math.PI * 2);
    ctx.fill();
  } else if (s.cursor === "ring") {
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = c["ui-muted"];
    ctx.lineWidth = 1 * px;
    ctx.beginPath();
    ctx.arc(x, y, 5 * px, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = c["ui-ink"];
    ctx.beginPath();
    ctx.arc(x, y, 1.25 * px, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = c["ui-ink"];
    ctx.lineWidth = 1 * px;
    ctx.beginPath();
    ctx.moveTo(x - 6 * px, y);
    ctx.lineTo(x - 2 * px, y);
    ctx.moveTo(x + 2 * px, y);
    ctx.lineTo(x + 6 * px, y);
    ctx.moveTo(x, y - 6 * px);
    ctx.lineTo(x, y - 2 * px);
    ctx.moveTo(x, y + 2 * px);
    ctx.lineTo(x, y + 6 * px);
    ctx.stroke();
  }
  ctx.restore();
}

/** On the page: the segment the strip shows, as an oxblood frame with a tab, and the pen's spot in it. */
export function paintPageOverlay(ctx: CanvasRenderingContext2D, v: ViewTransform, s: OverlayState): void {
  const c = COLORS[s.theme];
  const px = 1 / v.scale;
  const b = s.box;
  ctx.fillStyle = c["oxblood-soft"];
  ctx.globalAlpha = 0.35;
  roundRect(ctx, b.x, b.y, b.w, b.h, 6 * px);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = c.oxblood;
  ctx.lineWidth = 1.5 * px;
  roundRect(ctx, b.x, b.y, b.w, b.h, 6 * px);
  ctx.stroke();
  // The handle that drags the frame (and with it what the strip shows).
  ctx.fillStyle = c.oxblood;
  roundRect(ctx, b.x + b.w - 40 * px, b.y + b.h - 5 * px, 40 * px, 10 * px, 5 * px);
  ctx.fill();
  ctx.fillStyle = c["on-oxblood"];
  for (const dx of [-28, -20, -12]) {
    ctx.beginPath();
    ctx.arc(b.x + b.w + dx * px, b.y + b.h, 1.4 * px, 0, Math.PI * 2);
    ctx.fill();
  }
  paintNib(ctx, v, s);
  paintTools(ctx, v, s);
}

/** In the strip: the x-height guide on the writing line, the advance zone, the nib cursor. */
export function paintStripOverlay(ctx: CanvasRenderingContext2D, v: ViewTransform, s: OverlayState, baselineY: number): void {
  const c = COLORS[s.theme];
  const px = 1 / v.scale;
  const b = s.box;
  ctx.fillStyle = c["oxblood-soft"];
  ctx.globalAlpha = 0.45;
  ctx.fillRect(b.x + (1 - s.advanceZone) * b.w, b.y, s.advanceZone * b.w, b.h);
  ctx.globalAlpha = 1;
  if (s.stripGuide) {
    ctx.strokeStyle = c.rule;
    ctx.lineWidth = 1 * px;
    ctx.setLineDash([6 * px, 5 * px]);
    ctx.beginPath();
    const xh = baselineY - s.pitch * 0.45;
    ctx.moveTo(b.x, xh);
    ctx.lineTo(b.x + b.w, xh);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (s.hoverOn !== "page") paintNib(ctx, v, s);
  paintTools(ctx, v, s);
  paintSelection(ctx, v, s);
}
