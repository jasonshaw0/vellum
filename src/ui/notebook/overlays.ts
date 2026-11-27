// Tool feedback painted over the page and the strip, in page units, in theme colours:
// the strip's frame on the page, the nib cursor, the lasso path, the eraser ring...
import type { Vec } from "../../engine/types";
import { paintPrepared, type PreparedStroke } from "../../render/prepared";
import { COLORS, type Theme } from "../../styles/tokens";
import type { ViewTransform } from "../../view/mapper";
import type { ZoomBox } from "../../view/zoomBox";

export interface OverlayState {
  theme: Theme;
  box: ZoomBox;
  /** Pen position in page units while it is over where it writes. */
  hover: Vec | null;
  tool: string;
  eraserRadius: number;
  lassoPath: Vec[];
  drag: { dx: number; dy: number } | null;
  moving: PreparedStroke[];
  pitch: number;
  advanceZone: number;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Lasso path, eraser ring and the selection being dragged: drawn in every view. */
export function paintTools(ctx: CanvasRenderingContext2D, v: ViewTransform, s: OverlayState): void {
  const c = COLORS[s.theme];
  const px = 1 / v.scale;
  if (s.lassoPath.length > 1) {
    ctx.strokeStyle = c.oxblood;
    ctx.lineWidth = 1.5 * px;
    ctx.setLineDash([5 * px, 4 * px]);
    ctx.beginPath();
    ctx.moveTo(s.lassoPath[0]!.x, s.lassoPath[0]!.y);
    for (const p of s.lassoPath) ctx.lineTo(p.x, p.y);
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
  if (s.drag) {
    ctx.save();
    ctx.translate(s.drag.dx, s.drag.dy);
    for (const p of s.moving) paintPrepared(ctx, p, s.theme);
    ctx.restore();
  }
}

/** The nib cursor: a ring with a dot, drawn where the pen is (the system cursor is hidden). */
export function paintNib(ctx: CanvasRenderingContext2D, v: ViewTransform, s: OverlayState): void {
  if (!s.hover || s.tool === "eraser") return;
  const c = COLORS[s.theme];
  const px = 1 / v.scale;
  ctx.strokeStyle = c["ui-muted"];
  ctx.lineWidth = 1.5 * px;
  ctx.beginPath();
  ctx.arc(s.hover.x, s.hover.y, 13 * px, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = c["ui-ink"];
  ctx.beginPath();
  ctx.arc(s.hover.x, s.hover.y, 4 * px, 0, Math.PI * 2);
  ctx.fill();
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
  ctx.fillStyle = c.oxblood;
  roundRect(ctx, b.x + b.w - 30 * px, b.y + b.h - 3 * px, 30 * px, 6 * px, 3 * px);
  ctx.fill();
  if (s.hover) {
    ctx.beginPath();
    ctx.arc(s.hover.x, s.hover.y, 3 * px, 0, Math.PI * 2);
    ctx.fill();
  }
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
  ctx.strokeStyle = c.rule;
  ctx.lineWidth = 1 * px;
  ctx.setLineDash([6 * px, 5 * px]);
  ctx.beginPath();
  const xh = baselineY - s.pitch * 0.45;
  ctx.moveTo(b.x, xh);
  ctx.lineTo(b.x + b.w, xh);
  ctx.stroke();
  ctx.setLineDash([]);
  paintNib(ctx, v, s);
  paintTools(ctx, v, s);
}
