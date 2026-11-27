import { describe, expect, it } from "vitest";
import { PAGE_WIDTH } from "../engine/constants";
import { pageToScreen, screenToPage, type ViewTransform } from "./mapper";
import { followScroll, isTap, pageView, screenLayout, stripView } from "./strip";
import { advance, afterStroke, atLastLine, boxAtTap, createBox, lineOf, moveBox, onLine, resizeBox } from "./zoomBox";

const VP = { x: 0, y: 0, w: 2560, h: 1600 };
const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe("mappers", () => {
  it("round-trips page and screen points", () => {
    const L = screenLayout(VP, "zoom", 0.22);
    const box = createBox({ aspect: L.strip!.w / L.strip!.h, spacing: 64 }, 1.6);
    const views: ViewTransform[] = [pageView(L.pageArea, 100), stripView(L.strip!, box)];
    for (const v of views) {
      const p = { x: 123.4, y: 567.8 };
      close(screenToPage(v, pageToScreen(v, p)), p);
    }
  });

  it("the page view fits the page width to the page area", () => {
    const area = { x: 205, y: 0, w: 2150, h: 1224 };
    const v = pageView(area, 100);
    close(screenToPage(v, { x: 205, y: 0 }), { x: 0, y: 100 });
    close(screenToPage(v, { x: 205 + 2150, y: 0 }), { x: PAGE_WIDTH, y: 100 });
  });
});

describe("strip writing", () => {
  const env = { aspect: 2528 / 352, spacing: 64 };
  it("sizes the box from lines visible and keeps the strip's shape", () => {
    const b = createBox(env, 1.6);
    expect(b.h).toBeCloseTo(102.4);
    expect(b.w / b.h).toBeCloseTo(env.aspect);
  });
  it("puts the writing line's rule at 75% of the box", () => {
    const b = onLine(createBox(env, 1.6), 3, 0, env);
    expect(b.y + 0.75 * b.h).toBeCloseTo(192);
    expect(lineOf(b, 64)).toBe(3);
  });
  it("never goes above line 1 or off the page sideways", () => {
    const b = moveBox(createBox(env, 1.6), -5000, -5000, env);
    expect(lineOf(b, 64)).toBe(1);
    expect(b.x).toBe(0);
  });
  it("moves to a tapped spot on the page", () => {
    const b = boxAtTap(createBox(env, 1.6), { x: 200, y: 300 }, env);
    expect(lineOf(b, 64)).toBe(5);
    expect(b.x).toBeCloseTo(200 - 0.1 * b.w);
  });
  it("keeps line and x when strip height or spacing change", () => {
    const b = onLine(createBox(env, 1.6), 7, 300, env);
    const r = resizeBox(b, { aspect: 2528 / 480, spacing: 80 });
    expect(lineOf(r, 80)).toBe(7);
    expect(r.x).toBe(300);
    expect(r.w / r.h).toBeCloseTo(2528 / 480);
  });
  it("keeps the line when spacing changes while the box is capped at the page width", () => {
    const capped = { aspect: 20, spacing: 64 };
    const b = onLine(createBox(capped, 3), 7, 0, capped);
    expect(b.w).toBe(PAGE_WIDTH);
    expect(lineOf(resizeBox(b, { aspect: 20, spacing: 80 }, 64), 80)).toBe(7);
  });
  it("caps the box at the page width", () => {
    const b = createBox({ aspect: 20, spacing: 128 }, 3);
    expect(b.w).toBe(PAGE_WIDTH);
    expect(b.h).toBeCloseTo(PAGE_WIDTH / 20);
  });
  it("advances by the step and wraps at the right edge", () => {
    let b = createBox(env, 1.6);
    b = advance(b, 0.3, env);
    expect(b.x).toBeCloseTo(0.3 * b.w);
    b = moveBox(b, 99999, 0, env);
    b = advance(b, 0.3, env);
    expect(b.x).toBe(0);
    expect(lineOf(b, 64)).toBe(2);
  });
  it("only advances on lift when enabled and in the zone", () => {
    const b = createBox(env, 1.6);
    const end = { x: b.x + 0.9 * b.w, y: b.y };
    expect(afterStroke(b, end, { zone: 0.25, step: 0.6, onLift: false }, env)).toEqual(b);
    expect(afterStroke(b, end, { zone: 0.25, step: 0.6, onLift: true }, env).x).toBeGreaterThan(b.x);
  });
  it("maps the strip uniformly: x and y scale match", () => {
    const L = screenLayout({ x: 0, y: 0, w: 2560, h: 1600 }, "zoom", 0.22);
    const b = createBox({ aspect: L.strip!.w / L.strip!.h, spacing: 64 }, 1.6);
    const v = stripView(L.strip!, b);
    const p = screenToPage(v, { x: L.strip!.x + L.strip!.w, y: L.strip!.y + L.strip!.h });
    expect(p.x - b.x).toBeCloseTo(b.w);
    expect(p.y - b.y).toBeCloseTo(b.h);
  });
  it("lays out margins, page area above the strip, and whole mode", () => {
    const L = screenLayout({ x: 0, y: 0, w: 2560, h: 1600 }, "zoom", 0.22);
    expect(L.column.x).toBe(205);
    expect(L.pageArea.y + L.pageArea.h).toBe(L.strip!.y - 8);
    expect(screenLayout({ x: 0, y: 0, w: 2560, h: 1600 }, "whole", 0.22).strip).toBeNull();
  });
  it("scrolls the page only when the frame would leave it", () => {
    const view = pageView({ x: 205, y: 0, w: 2150, h: 1220 }, 0);
    const b = onLine(createBox(env, 1.6), 3, 0, env);
    expect(followScroll(0, b, view)).toBe(0);
    const far = onLine(b, 40, 0, env);
    expect(followScroll(0, far, view)).toBeCloseTo(far.y - (1220 / view.scale) / 3);
  });
  it("keeps the box on one sheet: below its header, above its last rule", () => {
    const sheet = { ...env, top: 1704, last: 30 };
    const b = moveBox(createBox(sheet, 1.6), 0, -99999, sheet);
    expect(lineOf(b, 64, 1704)).toBe(1);
    const low = moveBox(b, 0, 99999, sheet);
    expect(lineOf(low, 64, 1704)).toBe(30);
    expect(atLastLine(low, sheet)).toBe(true);
    expect(atLastLine(b, sheet)).toBe(false);
    expect(boxAtTap(b, { x: 0, y: 1704 + 64 * 4.5 }, sheet).y + 0.75 * b.h).toBeCloseTo(1704 + 64 * 5);
  });
  it("tells taps from drags", () => {
    expect(isTap({ x: 0, y: 0, t: 0 }, { x: 5, y: 5, t: 200 })).toBe(true);
    expect(isTap({ x: 0, y: 0, t: 0 }, { x: 20, y: 0, t: 100 })).toBe(false);
    expect(isTap({ x: 0, y: 0, t: 0 }, { x: 0, y: 0, t: 500 })).toBe(false);
  });
});
