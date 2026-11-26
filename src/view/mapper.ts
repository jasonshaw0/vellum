// Page units <-> CSS pixels. A ViewTransform shows the page region starting at
// `origin` inside `rect`: screen = (page - origin) * scale + rect.xy.
import { PAGE_WIDTH } from "../engine/constants";
import type { Vec } from "../engine/types";
import type { ZoomBox } from "./zoomBox";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ViewTransform {
  rect: Rect;
  origin: Vec;
  scale: number;
}

export function pageToScreen(v: ViewTransform, p: Vec): Vec {
  return { x: (p.x - v.origin.x) * v.scale + v.rect.x, y: (p.y - v.origin.y) * v.scale + v.rect.y };
}

export function screenToPage(v: ViewTransform, s: Vec): Vec {
  return { x: (s.x - v.rect.x) / v.scale + v.origin.x, y: (s.y - v.rect.y) / v.scale + v.origin.y };
}

/** Whole-page mode: the page fits the viewport width and scrolls vertically. */
export function wholePageView(viewport: Rect, scrollY: number): ViewTransform {
  return { rect: viewport, origin: { x: 0, y: scrollY }, scale: viewport.w / PAGE_WIDTH };
}

export interface ZoomLayout {
  /** The page overview across the top. */
  overview: ViewTransform;
  /** The magnified box view below it. */
  box: ViewTransform;
  /** Where pen input goes: the whole viewport (= the whole pad) maps onto the box. */
  input: ViewTransform;
}

export const OVERVIEW_SHARE = 0.35;
/** Largest share of the overview height the box frame may take. */
export const BOX_IN_OVERVIEW = 0.6;
const MARGIN = 8;

export function zoomLayout(viewport: Rect, box: ZoomBox): ZoomLayout {
  // The overview shrinks until the box takes at most BOX_IN_OVERVIEW of its height, so
  // there is always page above and below the line being written; the page is centred.
  const ovH = viewport.h * OVERVIEW_SHARE;
  const ovScale = Math.min(viewport.w / PAGE_WIDTH, (ovH * BOX_IN_OVERVIEW) / box.h);
  const ovOriginX = -(viewport.w / ovScale - PAGE_WIDTH) / 2;
  const ovOriginY = box.y + box.h / 2 - ovH / 2 / ovScale;
  const overview: ViewTransform = { rect: { x: viewport.x, y: viewport.y, w: viewport.w, h: ovH }, origin: { x: ovOriginX, y: ovOriginY }, scale: ovScale };

  const aspect = viewport.w / viewport.h;
  const top = viewport.y + ovH + MARGIN;
  const availH = viewport.h - ovH - 2 * MARGIN;
  const availW = viewport.w - 2 * MARGIN;
  const h = Math.max(1, Math.min(availH, availW / aspect));
  const w = h * aspect;
  const boxRect = { x: viewport.x + (viewport.w - w) / 2, y: top + (availH - h) / 2, w, h };
  const boxView: ViewTransform = { rect: boxRect, origin: { x: box.x, y: box.y }, scale: w / box.w };

  const input: ViewTransform = { rect: viewport, origin: { x: box.x, y: box.y }, scale: viewport.w / box.w };
  return { overview, box: boxView, input };
}
