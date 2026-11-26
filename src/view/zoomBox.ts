// The zoom box: the part of the page the whole pad writes into.
import { LINE_SPACING, PAGE_WIDTH } from "../engine/constants";
import type { Vec } from "../engine/types";

export interface ZoomBox {
  x: number;
  y: number;
  w: number;
  h: number;
  zoom: number;
}

export const DEFAULT_ZOOM = 2;
export const MIN_ZOOM = 1.25;
export const MAX_ZOOM = 5;
/** A stroke ending in the right quarter of the box moves the box along. */
export const ADVANCE_ZONE = 0.25;
/** How far the box moves along, as a share of its width. */
export const ADVANCE_STEP = 0.6;

function clampBox(b: ZoomBox): ZoomBox {
  return { ...b, x: Math.min(Math.max(0, b.x), PAGE_WIDTH - b.w), y: Math.max(0, b.y) };
}

function sized(zoom: number, aspect: number) {
  const w = PAGE_WIDTH / zoom;
  return { w, h: w / aspect };
}

export function createBox(viewportAspect: number, zoom = DEFAULT_ZOOM): ZoomBox {
  const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  return clampBox({ x: 0, y: LINE_SPACING, zoom: z, ...sized(z, viewportAspect) });
}

export function resizeBox(b: ZoomBox, viewportAspect: number): ZoomBox {
  return clampBox({ ...b, ...sized(b.zoom, viewportAspect) });
}

export function setZoom(b: ZoomBox, zoom: number, viewportAspect: number): ZoomBox {
  const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
  const { w, h } = sized(z, viewportAspect);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return clampBox({ x: cx - w / 2, y: cy - h / 2, w, h, zoom: z });
}

export function newLine(b: ZoomBox): ZoomBox {
  return clampBox({ ...b, x: 0, y: b.y + LINE_SPACING });
}

export function advance(b: ZoomBox): ZoomBox {
  if (b.x >= PAGE_WIDTH - b.w - 1e-6) return newLine(b);
  return clampBox({ ...b, x: b.x + ADVANCE_STEP * b.w });
}

export function afterStroke(b: ZoomBox, last: Vec): ZoomBox {
  return last.x > b.x + (1 - ADVANCE_ZONE) * b.w ? advance(b) : b;
}

export function moveBox(b: ZoomBox, dx: number, dy: number): ZoomBox {
  return clampBox({ ...b, x: b.x + dx, y: b.y + dy });
}
