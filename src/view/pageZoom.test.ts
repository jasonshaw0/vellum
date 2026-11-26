import { describe, expect, it } from "vitest";
import { PAGE_WIDTH } from "../engine/constants";
import { screenToPage } from "./mapper";
import { MAX_PAGE_ZOOM, MIN_PAGE_ZOOM, camView, clampCam, panBy, wheelZoomFactor, zoomAt } from "./pageZoom";

const area = { x: 205, y: 0, w: 2150, h: 1600 };
const fit = area.w / PAGE_WIDTH;

describe("page zoom", () => {
  it("at zoom 1 the page fits the column, like the plain page view", () => {
    const v = camView(area, { zoom: 1, x: 0, y: 100 });
    expect(v.scale).toBeCloseTo(fit);
    expect(v.origin).toEqual({ x: 0, y: 100 });
  });

  it("keeps the page point under the pointer while zooming", () => {
    const cam = { zoom: 1, x: 0, y: 300 };
    const anchor = { x: 900, y: 700 };
    const before = screenToPage(camView(area, cam), anchor);
    const z = zoomAt(area, cam, 2.5, anchor);
    expect(z.zoom).toBeCloseTo(2.5);
    const after = screenToPage(camView(area, z), anchor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("clamps zoom to its range", () => {
    expect(zoomAt(area, { zoom: 1, x: 0, y: 0 }, 100, { x: 900, y: 700 }).zoom).toBe(MAX_PAGE_ZOOM);
    expect(zoomAt(area, { zoom: 1, x: 0, y: 0 }, 0.01, { x: 900, y: 700 }).zoom).toBe(MIN_PAGE_ZOOM);
  });

  it("centres the page when zoomed out, and keeps it on screen when zoomed in", () => {
    const out = clampCam(area, { zoom: 0.5, x: 300, y: 0 });
    const visibleW = area.w / (fit * 0.5);
    expect(out.x).toBeCloseTo(-(visibleW - PAGE_WIDTH) / 2);
    const left = clampCam(area, { zoom: 2, x: -500, y: -40 });
    expect(left.x).toBe(0);
    expect(left.y).toBe(0);
    const right = clampCam(area, { zoom: 2, x: 5000, y: 0 });
    expect(right.x).toBeCloseTo(PAGE_WIDTH - PAGE_WIDTH / 2);
  });

  it("pans by screen pixels in both directions", () => {
    const cam = panBy(area, { zoom: 2, x: 100, y: 100 }, 2 * fit * 10, 2 * fit * 20);
    expect(cam.x).toBeCloseTo(110);
    expect(cam.y).toBeCloseTo(120);
  });

  it("turns a pinch step into a small factor and a mouse notch into a bounded one", () => {
    expect(wheelZoomFactor(-5, 0)).toBeCloseTo(Math.exp(0.05));
    expect(wheelZoomFactor(100, 0)).toBeCloseTo(0.8);
    expect(wheelZoomFactor(-100, 0)).toBeCloseTo(1.25);
    expect(wheelZoomFactor(-3, 1)).toBeCloseTo(1.25);
  });
});
