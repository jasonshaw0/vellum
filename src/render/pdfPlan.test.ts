import { describe, expect, it } from "vitest";
import { Lru, TILE_PX, renderPlan, scaleStep } from "./pdfPlan";

describe("PDF render steps", () => {
  it("rounds the scale up to steps of √2, so a render is never softer than the screen", () => {
    expect(scaleStep(1)).toBeCloseTo(1, 9);
    expect(scaleStep(1.2)).toBeCloseTo(Math.SQRT2, 9);
    expect(scaleStep(1.5)).toBeCloseTo(2, 9);
    expect(scaleStep(0.6)).toBeCloseTo(Math.SQRT1_2, 9);
    for (const k of [0.13, 0.5, 0.77, 1.9, 3.3, 7]) {
      expect(scaleStep(k)).toBeGreaterThanOrEqual(k - 1e-9);
      expect(scaleStep(k)).toBeLessThan(k * Math.SQRT2 + 1e-9);
    }
  });

  it("gives nearby scales the same step (one render serves a range of zooms)", () => {
    expect(scaleStep(1.05)).toBe(scaleStep(1.4));
  });
});

describe("PDF render plan", () => {
  const rect = { w: 1120, h: 1584 };

  it("renders the whole page when it fits the pixel budget", () => {
    const p = renderPlan(rect, 1, { x0: 0, y0: 0, x1: 1120, y1: 800 }, 4e6);
    expect(p).toEqual({ kind: "full", w: 1120, h: 1584 });
  });

  it("renders only the tiles in view when the whole page would be too big", () => {
    const k = 4;
    const p = renderPlan(rect, k, { x0: 0, y0: 300, x1: 300, y1: 600 }, 4e6);
    expect(p.kind).toBe("tiles");
    if (p.kind !== "tiles") return;
    const T = TILE_PX / k;
    expect(p.size).toBe(T);
    // x 0–300 at 256 units a tile: columns 0 and 1; y 300–600: rows 1 and 2 (rows start at 0).
    expect(p.tiles).toEqual([
      { col: 0, row: 1, x: 0, y: T, w: T, h: T },
      { col: 1, row: 1, x: T, y: T, w: T, h: T },
      { col: 0, row: 2, x: 0, y: 2 * T, w: T, h: T },
      { col: 1, row: 2, x: T, y: 2 * T, w: T, h: T },
    ]);
  });

  it("cuts the last tiles at the page's edge and skips what is off the page", () => {
    const k = 4, T = TILE_PX / k;
    const p = renderPlan(rect, k, { x0: 1030, y0: 1540, x1: 5000, y1: 9000 }, 4e6);
    if (p.kind !== "tiles") throw new Error("expected tiles");
    expect(p.tiles).toEqual([{ col: 4, row: 6, x: 4 * T, y: 6 * T, w: 1120 - 4 * T, h: 1584 - 6 * T }]);
    expect(renderPlan(rect, k, { x0: 0, y0: 2000, x1: 100, y1: 2100 }, 4e6)).toEqual({ kind: "tiles", size: T, tiles: [] });
  });
});

describe("LRU", () => {
  it("drops the least recently used entries past its budget", () => {
    const gone: string[] = [];
    const lru = new Lru<string, { n: string; cost: number }>(10, (v) => v.cost, (v) => gone.push(v.n));
    lru.set("a", { n: "a", cost: 4 });
    lru.set("b", { n: "b", cost: 4 });
    lru.get("a");
    lru.set("c", { n: "c", cost: 4 });
    expect(gone).toEqual(["b"]);
    expect(lru.get("a")?.n).toBe("a");
    expect(lru.get("b")).toBeUndefined();
    expect(lru.size).toBe(8);
  });

  it("keeps the newest entry even when it alone is over budget", () => {
    const lru = new Lru<string, number>(5, (v) => v, () => {});
    lru.set("a", 3);
    lru.set("big", 50);
    expect(lru.get("big")).toBe(50);
    expect(lru.get("a")).toBeUndefined();
  });

  it("lists what it holds", () => {
    const lru = new Lru<string, number>(100, () => 1, () => {});
    lru.set("x", 1);
    lru.set("y", 2);
    expect([...lru.keys()].sort()).toEqual(["x", "y"]);
  });
});
