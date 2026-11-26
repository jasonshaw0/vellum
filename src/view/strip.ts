// Screen layout for strip writing: the page column between two dark margins, and the
// magnified strip across the bottom that the pen writes in.
import { PAGE_WIDTH } from "../engine/constants";
import type { Vec } from "../engine/types";
import type { Rect, ViewTransform } from "./mapper";
import type { ZoomBox } from "./zoomBox";

/** Narrowest side margin (room for the tool margin). */
export const MARGIN_MIN = 140;
/** Gap between the strip and the window edges. */
export const STRIP_INSET = 16;
/** Gap between the page area and the strip. */
export const STRIP_GAP = 8;

const TAP_MOVE = 8;
const TAP_MS = 300;

export interface ScreenLayout {
  /** The page column between the margins, full height. */
  column: Rect;
  /** Where the page is shown at normal size. */
  pageArea: Rect;
  /** The writing strip (zoom mode only). */
  strip: Rect | null;
}

export function screenLayout(viewport: Rect, mode: "zoom" | "whole", stripHeight: number): ScreenLayout {
  const { x, y, w, h } = viewport;
  const margin = Math.max(MARGIN_MIN, Math.round(0.08 * w));
  const column = { x: x + margin, y, w: Math.max(1, w - 2 * margin), h };
  if (mode === "whole") return { column, pageArea: column, strip: null };
  const stripH = Math.max(1, Math.round(stripHeight * h));
  const strip = { x: x + STRIP_INSET, y: y + h - stripH - STRIP_INSET, w: Math.max(1, w - 2 * STRIP_INSET), h: stripH };
  const pageArea = { ...column, h: Math.max(1, strip.y - STRIP_GAP - column.y) };
  return { column, pageArea, strip };
}

/** The page at normal size: page width fits the area, scrolled down by `scrollY` page units. */
export function pageView(pageArea: Rect, scrollY: number): ViewTransform {
  return { rect: pageArea, origin: { x: 0, y: scrollY }, scale: pageArea.w / PAGE_WIDTH };
}

/** The strip shows the box; the box has the strip's shape, so x and y scale equally.
 *  This is also where pen input in the strip lands. */
export function stripView(strip: Rect, box: ZoomBox): ViewTransform {
  return { rect: strip, origin: { x: box.x, y: box.y }, scale: strip.w / box.w };
}

/** The page scroll after the box moved: unchanged while the box is visible, otherwise
 *  the box about a third of the way down. */
export function followScroll(scrollY: number, box: ZoomBox, view: ViewTransform): number {
  const visible = view.rect.h / view.scale;
  if (box.y >= scrollY && box.y + box.h <= scrollY + visible) return scrollY;
  return Math.max(0, box.y - visible / 3);
}

export function isTap(down: { x: number; y: number; t: number }, up: { x: number; y: number; t: number }): boolean {
  return Math.hypot(up.x - down.x, up.y - down.y) <= TAP_MOVE && up.t - down.t <= TAP_MS;
}

export function inRect(r: Rect, p: Vec): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
