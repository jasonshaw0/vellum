import { describe, expect, it } from "vitest";
import { LINE_SPACING, PAGE_WIDTH } from "../engine/constants";
import { pageToScreen, screenToPage, wholePageView, zoomLayout, OVERVIEW_SHARE, type ViewTransform } from "./mapper";
import { MAX_ZOOM, advance, afterStroke, createBox, newLine, resizeBox, setZoom } from "./zoomBox";

const VP = { x: 0, y: 0, w: 2560, h: 1600 };
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe("mappers", () => {
  it("round-trips page and screen points", () => {
    const views: ViewTransform[] = [wholePageView(VP, 100), zoomLayout(VP, createBox(1.6)).box, zoomLayout(VP, createBox(1.6)).input];
    for (const v of views) {
      const p = { x: 123.4, y: 567.8 };
      close(screenToPage(v, pageToScreen(v, p)), p);
    }
  });

  it("whole page fits the page width to the viewport", () => {
    const v = wholePageView(VP, 100);
    close(screenToPage(v, { x: 0, y: 0 }), { x: 0, y: 100 });
    close(screenToPage(v, { x: 2560, y: 0 }), { x: PAGE_WIDTH, y: 100 });
  });
});

describe("zoom box", () => {
  it("starts 800x500 at the default zoom on a 16:10 screen", () => {
    const b = createBox(1.6);
    expect(b.w).toBe(800);
    expect(b.h).toBe(500);
    expect(b.x).toBe(0);
    expect(b.y).toBe(LINE_SPACING);
  });

  it("maps the whole viewport onto the box, and shows the box at the screen's shape in the lower part", () => {
    const box = createBox(1.6);
    const l = zoomLayout(VP, box);
    close(screenToPage(l.input, { x: 0, y: 0 }), { x: box.x, y: box.y });
    close(screenToPage(l.input, { x: VP.w, y: VP.h }), { x: box.x + box.w, y: box.y + box.h });
    const r = l.box.rect;
    expect(r.w / r.h).toBeCloseTo(VP.w / VP.h, 6);
    expect(r.y).toBeGreaterThanOrEqual(VP.h * OVERVIEW_SHARE);
    expect(r.y + r.h).toBeLessThanOrEqual(VP.h);
    close(screenToPage(l.box, { x: r.x, y: r.y }), { x: box.x, y: box.y });
  });

  it("shows the whole box with page around it in the overview", () => {
    for (const vp of [VP, { x: 0, y: 0, w: 1600, h: 934 }]) {
      const box = { ...createBox(vp.w / vp.h), y: 640 };
      const ov = zoomLayout(vp, box).overview;
      const top = pageToScreen(ov, { x: box.x, y: box.y });
      const bottom = pageToScreen(ov, { x: box.x + box.w, y: box.y + box.h });
      expect(top.y).toBeGreaterThan(ov.rect.y);
      expect(bottom.y).toBeLessThan(ov.rect.y + ov.rect.h);
      expect((bottom.y - top.y) / ov.rect.h).toBeLessThanOrEqual(0.6 + 1e-9);
      // the page is centred horizontally
      const left = pageToScreen(ov, { x: 0, y: 0 }).x, right = pageToScreen(ov, { x: PAGE_WIDTH, y: 0 }).x;
      expect(left - ov.rect.x).toBeCloseTo(ov.rect.x + ov.rect.w - right, 6);
    }
  });

  it("keeps the window's shape and stays on the page after a resize", () => {
    const b = { ...createBox(1.6), x: PAGE_WIDTH - 800 };
    const r = resizeBox(b, 0.9);
    expect(r.x + r.w).toBeLessThanOrEqual(PAGE_WIDTH + 1e-9);
    expect(r.h).toBeCloseTo(r.w / 0.9, 9);
  });

  it("advances along the line and wraps at the right edge", () => {
    const b = createBox(1.6);
    expect(advance(b).x).toBeCloseTo(0.6 * b.w, 9);
    const atEdge = { ...b, x: PAGE_WIDTH - b.w };
    const wrapped = afterStroke(atEdge, { x: PAGE_WIDTH - 10, y: b.y + 10 });
    expect(wrapped.x).toBe(0);
    expect(wrapped.y).toBe(b.y + LINE_SPACING);
    expect(newLine(b)).toMatchObject({ x: 0, y: b.y + LINE_SPACING });
  });

  it("stays put when the stroke ends left of the advance zone", () => {
    const b = createBox(1.6);
    expect(afterStroke(b, { x: b.x + 0.7 * b.w, y: b.y })).toEqual(b);
    expect(afterStroke(b, { x: b.x + 0.8 * b.w, y: b.y }).x).toBeCloseTo(0.6 * b.w, 9);
  });

  it("clamps zoom and keeps the centre", () => {
    const b = { ...createBox(1.6), x: 300, y: 400 };
    const z = setZoom(b, 99, 1.6);
    expect(z.zoom).toBe(MAX_ZOOM);
    expect(z.x + z.w / 2).toBeCloseTo(b.x + b.w / 2, 6);
    expect(z.y + z.h / 2).toBeCloseTo(b.y + b.h / 2, 6);
  });
});
