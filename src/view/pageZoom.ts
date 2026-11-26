// Free zoom and pan of the page in whole-page mode (Ctrl+scroll, touchpad pinch).
import { PAGE_WIDTH } from "../engine/constants";
import type { Vec } from "../engine/types";
import type { Rect, ViewTransform } from "./mapper";

/** `zoom` 1 = page width fits the area; `x`, `y` = page point at the area's top-left. */
export interface PageCam {
  zoom: number;
  x: number;
  y: number;
}

export const MIN_PAGE_ZOOM = 0.5;
export const MAX_PAGE_ZOOM = 6;
/** Pinch steps are small pixel deltas; this makes them feel like the fingers' spread. */
const PINCH_RATE = 0.01;
/** A mouse wheel notch is ~100 px; cap each event so one notch is a gentle step. */
const MAX_STEP = 1.25;

export function camView(area: Rect, cam: PageCam): ViewTransform {
  return { rect: area, origin: { x: cam.x, y: cam.y }, scale: (area.w / PAGE_WIDTH) * cam.zoom };
}

/** Zoom within range; page centred when narrower than the area, otherwise kept on screen; top at y ≥ 0. */
export function clampCam(area: Rect, cam: PageCam): PageCam {
  const zoom = Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, cam.zoom));
  const visibleW = area.w / ((area.w / PAGE_WIDTH) * zoom);
  const x = visibleW >= PAGE_WIDTH ? -(visibleW - PAGE_WIDTH) / 2 : Math.min(Math.max(0, cam.x), PAGE_WIDTH - visibleW);
  return { zoom, x, y: Math.max(0, cam.y) };
}

/** Zoom by `factor`, keeping the page point under the screen point `anchor` still. */
export function zoomAt(area: Rect, cam: PageCam, factor: number, anchor: Vec): PageCam {
  const before = camView(area, cam);
  const px = (anchor.x - area.x) / before.scale + cam.x;
  const py = (anchor.y - area.y) / before.scale + cam.y;
  const zoom = Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, cam.zoom * factor));
  const scale = (area.w / PAGE_WIDTH) * zoom;
  return clampCam(area, { zoom, x: px - (anchor.x - area.x) / scale, y: py - (anchor.y - area.y) / scale });
}

/** Move the view by screen pixels (wheel / two-finger scroll deltas). */
export function panBy(area: Rect, cam: PageCam, dx: number, dy: number): PageCam {
  const scale = camView(area, cam).scale;
  return clampCam(area, { ...cam, x: cam.x + dx / scale, y: cam.y + dy / scale });
}

/** Zoom factor for one Ctrl+wheel / pinch event. `deltaMode` 0 = pixels, 1 = lines, 2 = pages. */
export function wheelZoomFactor(deltaY: number, deltaMode: number): number {
  const px = deltaMode === 0 ? deltaY : deltaY * 100;
  return Math.min(MAX_STEP, Math.max(1 / MAX_STEP, Math.exp(-px * PINCH_RATE)));
}
