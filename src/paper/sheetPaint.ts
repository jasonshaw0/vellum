// Draws a sheet of paper in page units: the paper, its rules (or grid, or dots), the
// double margin rule and the header band's text. Shared by the page, the writing strip,
// the page map's thumbnail and the Pen Lab's test strip. DOM-free apart from the canvas.
import { MARGIN_INSET, PAGE_WIDTH } from "../engine/constants";
import type { SheetBounds } from "../doc/sheets";
import { paperGeometry, type PaperSpec } from "./pattern";

export interface PaperColors {
  paper: string;
  rule: string;
  margin: string;
  eyebrow: string;
  folio: string;
}

export interface SheetHeader {
  /** Upper-case label in the brand colour (the note's title). */
  eyebrow: string;
  /** Italic subject after it (the course). */
  subject: string;
  /** Written-out date on the right. */
  date: string;
  /** "p. 3" */
  folio: string;
}

export interface SheetPaintOpts {
  spec: PaperSpec & { lineStrength: number };
  colors: PaperColors;
  header: SheetHeader | null;
  /** Screen pixels per page unit, so hairlines stay one pixel wide. */
  scale: number;
  /** Fonts for the header (CSS font-family stacks). */
  fonts: { ui: string; serif: string };
}

/** Paints the part of `sheet` inside `visible` (page units). The caller set up the transform. */
export function paintSheet(ctx: CanvasRenderingContext2D, sheet: SheetBounds, visible: { minY: number; maxY: number }, o: SheetPaintOpts): void {
  const top = Math.max(sheet.top, visible.minY);
  const bottom = Math.min(sheet.bottom, visible.maxY);
  if (bottom <= top) return;
  const px = 1 / o.scale;
  ctx.fillStyle = o.colors.paper;
  ctx.fillRect(0, top, PAGE_WIDTH, bottom - top);

  const g = paperGeometry(o.spec, sheet, top, bottom);
  ctx.save();
  ctx.globalAlpha = o.spec.lineStrength;
  if (g.dots) {
    ctx.fillStyle = o.colors.rule;
    ctx.beginPath();
    const r = Math.max(1.1 * px, 1.4);
    for (const x of g.cols) for (const y of g.rows) {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
  } else {
    ctx.strokeStyle = o.colors.rule;
    ctx.lineWidth = Math.max(px, 1);
    ctx.beginPath();
    for (const y of g.rows) {
      ctx.moveTo(0, y);
      ctx.lineTo(PAGE_WIDTH, y);
    }
    const gridTop = Math.max(top, sheet.ruleTop);
    for (const x of g.cols) {
      ctx.moveTo(x, gridTop);
      ctx.lineTo(x, bottom);
    }
    ctx.stroke();
  }
  ctx.restore();

  if (g.marginX !== null) {
    // A double rule, like the printed margin of a college-ruled pad.
    ctx.strokeStyle = o.colors.margin;
    ctx.lineWidth = Math.max(px, 1);
    ctx.beginPath();
    for (const x of [g.marginX - 1.5, g.marginX + 1.5]) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
    }
    ctx.stroke();
  }

  if (o.header && sheet.ruleTop > top) paintHeader(ctx, sheet, o);
}

function paintHeader(ctx: CanvasRenderingContext2D, sheet: SheetBounds, o: SheetPaintOpts) {
  const h = o.header!;
  const baseline = sheet.top + (sheet.ruleTop - sheet.top) * 0.62;
  const left = MARGIN_INSET + 32;
  const right = PAGE_WIDTH - 48;
  ctx.save();
  ctx.textBaseline = "alphabetic";
  // Eyebrow: Instrument Sans 600 12px, tracked out.
  ctx.font = `600 12px ${o.fonts.ui}`;
  ctx.fillStyle = o.colors.eyebrow;
  const eyebrow = fit(ctx, h.eyebrow.toUpperCase(), 360, 0.14 * 12);
  drawTracked(ctx, eyebrow, left, baseline, 0.14 * 12);
  const eyebrowW = trackedWidth(ctx, eyebrow, 0.14 * 12);
  // Folio and date on the right, subject after the eyebrow: Newsreader italic 18px.
  ctx.font = `italic 400 18px ${o.fonts.serif}`;
  ctx.fillStyle = o.colors.folio;
  ctx.textAlign = "right";
  ctx.fillText(h.folio, right, baseline);
  const folioW = ctx.measureText(h.folio).width;
  const dateRight = right - folioW - 32;
  ctx.fillText(h.date, dateRight, baseline);
  const dateW = ctx.measureText(h.date).width;
  ctx.textAlign = "left";
  const subjectLeft = left + eyebrowW + 32;
  const room = dateRight - dateW - 32 - subjectLeft;
  if (room > 40 && h.subject) ctx.fillText(fit(ctx, h.subject, room), subjectLeft, baseline);
  ctx.restore();
}

function trackedWidth(ctx: CanvasRenderingContext2D, s: string, tracking: number): number {
  return ctx.measureText(s).width + tracking * Math.max(0, s.length - 1);
}

function drawTracked(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, tracking: number) {
  let cx = x;
  for (const ch of s) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + tracking;
  }
}

/** Shortens `s` with an ellipsis to fit `max` page units. */
function fit(ctx: CanvasRenderingContext2D, s: string, max: number, tracking = 0): string {
  if (trackedWidth(ctx, s, tracking) <= max) return s;
  let t = s;
  while (t.length > 1 && trackedWidth(ctx, t + "…", tracking) > max) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

/** "Thursday, 27 November" (the year is added when it isn't this year). */
export function folioDate(d: Date, now = new Date()): string {
  const opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" };
  if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
  const parts = new Intl.DateTimeFormat("en-GB", opts).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")}, ${get("day")} ${get("month")}${opts.year ? ` ${get("year")}` : ""}`;
}
