import { describe, expect, it } from "vitest";
import {
  AXES_ARROW,
  AXES_FONT,
  AXES_STYLE,
  axesBounds,
  axesGeometry,
  axesMap,
  axesSteps,
  axesTicks,
  formatTick,
  newAxes,
  niceStep,
  onAxesLines,
  parseAxes,
  parseAxesStyle,
  type Axes,
} from "./axes";
import { readPage, serializePage } from "./serialize";
import { hitShape, moveHandle, parseShape, shapePen, shapeStroke, type Shape } from "./shapes";

const AX: Axes = { x: [-5, 5], y: [-5, 5], tick: "auto", grid: "none", marks: true, numbers: true, arrows: true };
const axes = (over: Partial<Axes> = {}, a = { x: 100, y: 100 }, b = { x: 500, y: 500 }): Shape => ({ kind: "axes", a, b, fill: "none", axes: { ...AX, ...over } });

describe("nice ticks", () => {
  it("steps by 1, 2 or 5 × 10ⁿ, with at most the ticks asked for", () => {
    expect(niceStep(10, 10)).toBe(1);
    expect(niceStep(12, 10)).toBe(2);
    expect(niceStep(21, 10)).toBe(5);
    expect(niceStep(1, 10)).toBeCloseTo(0.1);
    expect(niceStep(0.03, 10)).toBeCloseTo(0.005);
    expect(niceStep(3000, 10)).toBe(500);
    expect(niceStep(10, 3)).toBe(5);
  });
  it("aims for about five to ten ticks on any span", () => {
    for (const span of [0.7, 3, 7.5, 10, 13, 42, 99, 250, 1e4]) {
      const n = span / niceStep(span, 10);
      expect(n).toBeGreaterThanOrEqual(4);
      expect(n).toBeLessThanOrEqual(10);
    }
  });
  it("puts ticks on whole multiples of the step inside the range", () => {
    expect(axesTicks(-5, 5, 1)).toEqual([-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5]);
    expect(axesTicks(0.15, 0.62, 0.1)).toEqual([0.2, 0.3, 0.4, 0.5, 0.6]);
    expect(axesTicks(-1, 1, 0.2)).toContain(0.6);
  });
  it("labels to the step's decimals, with a real minus", () => {
    expect(formatTick(0.30000000000000004, 0.1)).toBe("0.3");
    expect(formatTick(-2, 1)).toBe("−2");
    expect(formatTick(-0, 0.5)).toBe("0");
    expect(formatTick(1.5, 0.5)).toBe("1.5");
    expect(formatTick(1000, 500)).toBe("1000");
  });
});

describe("page ↔ value", () => {
  it("maps the box to the ranges, y upwards", () => {
    const m = axesMap(axes({ x: [0, 10], y: [-2, 2] }, { x: 100, y: 200 }, { x: 300, y: 400 }));
    expect(m.toPage({ x: 0, y: -2 })).toEqual({ x: 100, y: 400 });
    expect(m.toPage({ x: 10, y: 2 })).toEqual({ x: 300, y: 200 });
    expect(m.toPage({ x: 5, y: 0 })).toEqual({ x: 200, y: 300 });
    const v = m.toValue({ x: 150, y: 250 });
    expect(v.x).toBeCloseTo(2.5);
    expect(v.y).toBeCloseTo(1);
  });
  it("doesn't mind which corner the box was drawn from", () => {
    const m = axesMap(axes({ x: [0, 10], y: [0, 10] }, { x: 300, y: 100 }, { x: 100, y: 300 }));
    expect(m.toPage({ x: 0, y: 0 })).toEqual({ x: 100, y: 300 });
  });
  it("keeps its ranges when the box is reshaped by a handle", () => {
    const s = axes({ x: [-3, 7], y: [0, 4] });
    const t = moveHandle(s, 2, { x: 900, y: 300 });
    expect(t.axes).toEqual(s.axes);
    const m = axesMap(t);
    expect(m.toPage({ x: -3, y: 0 })).toEqual({ x: 100, y: 300 });
    expect(m.toPage({ x: 7, y: 4 })).toEqual({ x: 900, y: 100 });
  });
});

describe("axes geometry", () => {
  const textSizes = (s: Shape) => new Set(axesGeometry(s, 2).texts.map((t) => t.size));
  it("keeps the labels one size however large the box", () => {
    const small = axes({}, { x: 0, y: 0 }, { x: 200, y: 150 });
    const big = axes({}, { x: 0, y: 0 }, { x: 1000, y: 900 });
    expect([...textSizes(small)]).toEqual([AXES_FONT]);
    expect([...textSizes(big)]).toEqual([AXES_FONT]);
  });
  it("keeps the arrowheads one size however large the box", () => {
    const head = (s: Shape) => {
      const h = axesGeometry(s, 2).lines.find((l) => l.kind === "arrow")!;
      return Math.hypot(h.pts[0]!.x - h.pts[1]!.x, h.pts[0]!.y - h.pts[1]!.y);
    };
    expect(head(axes({}, { x: 0, y: 0 }, { x: 200, y: 150 }))).toBeCloseTo(AXES_ARROW);
    expect(head(axes({}, { x: 0, y: 0 }, { x: 1000, y: 900 }))).toBeCloseTo(AXES_ARROW);
  });
  it("crosses at (0, 0) when it is in range, else at the box's edge", () => {
    const axisY = (s: Shape) => axesGeometry(s, 2).lines.find((l) => l.kind === "axis" && l.pts[0]!.y === l.pts[1]!.y)!.pts[0]!.y;
    const axisX = (s: Shape) => axesGeometry(s, 2).lines.find((l) => l.kind === "axis" && l.pts[0]!.x === l.pts[1]!.x)!.pts[0]!.x;
    expect(axisY(axes())).toBe(300);
    expect(axisX(axes())).toBe(300);
    expect(axisY(axes({ y: [2, 8] }))).toBe(500); // all above zero: the x-axis runs along the bottom
    expect(axisY(axes({ y: [-8, -2] }))).toBe(100);
    expect(axisX(axes({ x: [1, 9] }))).toBe(100);
    expect(axisX(axes({ x: [-9, -1] }))).toBe(500);
  });
  it("spaces auto ticks to the box, and labels each with one 0 at the origin", () => {
    const g = axesGeometry(axes(), 2);
    const labels = g.texts.map((t) => t.text);
    expect(labels.filter((t) => t === "0")).toHaveLength(1);
    expect(labels).toContain("−5");
    expect(labels).toContain("5");
    // A small box gets fewer ticks on the same range.
    const few = axesGeometry(axes({}, { x: 0, y: 0 }, { x: 120, y: 120 }), 2);
    expect(few.lines.filter((l) => l.kind === "tick").length).toBeLessThan(g.lines.filter((l) => l.kind === "tick").length);
  });
  it("draws what it is asked to: marks, numbers, arrows and the grid", () => {
    const bare = axesGeometry(axes({ marks: false, numbers: false, arrows: false }), 2);
    expect(bare.texts).toEqual([]);
    expect(bare.lines.map((l) => l.kind)).toEqual(["axis", "axis"]);
    const major = axesGeometry(axes({ grid: "major", tick: { x: 1, y: 1 } }), 2).lines.filter((l) => l.kind === "grid");
    expect(major.length).toBe(20); // 11 + 11 lines, less the two under the axes
    const minor = axesGeometry(axes({ grid: "minor", tick: { x: 1, y: 1 } }), 2).lines.filter((l) => l.kind === "minor");
    expect(minor.length).toBeGreaterThan(major.length);
  });
  it("uses a fixed interval as given, and falls back to auto when it would be thousands", () => {
    const ticks = (t: Axes["tick"]) => axesGeometry(axes({ tick: t }), 2).lines.filter((l) => l.kind === "tick").length;
    expect(ticks({ x: 2.5, y: 5 })).toBe(5 + 3 - 2); // x: −5, −2.5, 2.5, 5 (+0 under the axis); y: −5, 5
    expect(ticks({ x: 0.0001, y: 0.0001 })).toBe(ticks("auto"));
  });
  it("bounds include the labels and arrowheads outside the box", () => {
    const s = axes({ x: [1, 9], y: [1, 9] });
    const b = axesBounds(s, 2);
    expect(b.minX).toBeLessThan(100);
    expect(b.maxY).toBeGreaterThan(500);
    expect(b.minY).toBeLessThan(100); // the y arrow overshoots the top
  });
});

describe("axes model", () => {
  it("parses what it can and fills the rest", () => {
    expect(parseAxes(undefined)).toEqual({ x: [-5, 5], y: [-5, 5], ...AXES_STYLE });
    expect(parseAxes({ x: [3, 1], y: [0, 2], tick: { x: 1, y: -1 }, grid: "minor", marks: false, numbers: "yes", arrows: false })).toEqual({
      x: [-5, 5],
      y: [0, 2],
      tick: "auto",
      grid: "minor",
      marks: false,
      numbers: true,
      arrows: false,
    });
    expect(parseAxes({ tick: { x: 0.5, y: 2 } }).tick).toEqual({ x: 0.5, y: 2 });
  });
  it("reads the defaults for new axes from settings", () => {
    expect(parseAxesStyle({ grid: "major", tick: "auto", marks: 0 })).toEqual({ ...AXES_STYLE, grid: "major" });
    expect(parseAxesStyle({ tick: { x: 2, y: 2 } }).tick).toEqual({ x: 2, y: 2 });
  });
  it("new axes take the style, and ranges that keep x and y units about square", () => {
    const n = newAxes({ ...AXES_STYLE, grid: "major" }, { x: 0, y: 0 }, { x: 400, y: 240 });
    expect(n.grid).toBe("major");
    expect(n.x).toEqual([-5, 5]);
    expect(n.y).toEqual([-3, 3]);
    expect(newAxes(AXES_STYLE, { x: 0, y: 0 }, { x: 400, y: 10 }).y).toEqual([-1, 1]);
  });
  it("is saved and read back with its ranges and marks", () => {
    const s = shapeStroke("ax", axes({ x: [0, 12], grid: "minor", tick: { x: 3, y: 1 }, arrows: false }), shapePen("carbon", 2));
    const page = { id: "p", size: "a4" as const, sheets: 1, strokes: [s] };
    const json = JSON.parse(serializePage(page));
    expect(json.version).toBe(4);
    const back = readPage(serializePage(page), "p");
    expect(back.kind).toBe("ok");
    if (back.kind !== "ok") return;
    expect(back.page.strokes[0]!.shape).toEqual(s.shape);
    // A shape without its axes field (or a broken one) still reads as axes, with the defaults.
    expect(parseShape({ kind: "axes", a: [0, 0], b: [10, 10], fill: "none" })!.axes).toEqual(parseAxes(undefined));
  });
  it("is picked anywhere inside its box, and moved by its edge or its axes", () => {
    const s = axes({ x: [1, 9], y: [1, 9] });
    expect(hitShape(s, 2, { x: 420, y: 170 }, 4)).toBe(true);
    expect(hitShape(s, 2, { x: 520, y: 170 }, 4)).toBe(false);
    expect(onAxesLines(s, 2, { x: 420, y: 170 }, 4)).toBe(false);
    expect(onAxesLines(s, 2, { x: 420, y: 101 }, 4)).toBe(true);
    expect(onAxesLines(axes(), 2, { x: 420, y: 301 }, 4)).toBe(true); // the x-axis through the middle
  });
  it("tells the intervals in use, for Fixed to start from", () => {
    expect(axesSteps(axes())).toEqual({ x: 1, y: 1 });
    expect(axesSteps(axes({ tick: { x: 2, y: 0.5 } }))).toEqual({ x: 2, y: 0.5 });
  });
});
