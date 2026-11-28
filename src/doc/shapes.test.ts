import { describe, expect, it } from "vitest";
import { eraseStroke } from "./erase";
import { PageDoc } from "./pageDoc";
import { readPage, serializePage } from "./serialize";
import {
  constrain,
  hitShape,
  inkPoints,
  measure,
  moveHandle,
  parseShape,
  shapeHandles,
  shapePen,
  shapeRaw,
  shapeStroke,
  snapToPoint,
  type Shape,
} from "./shapes";

const line: Shape = { kind: "line", a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, fill: "none" };
const rect: Shape = { kind: "rect", a: { x: 0, y: 0 }, b: { x: 100, y: 50 }, fill: "none" };

describe("shapes", () => {
  it("samples the outline densely, from end to end", () => {
    const raw = shapeRaw(line, 3);
    expect(raw[0]).toMatchObject({ x: 0, y: 0 });
    expect(raw.at(-1)).toMatchObject({ x: 100, y: 0 });
    expect(raw.length).toBeGreaterThanOrEqual(50);
    const r = shapeRaw(rect, 3);
    expect(r[0]).toMatchObject({ x: 0, y: 0 });
    expect(r.at(-1)).toMatchObject({ x: 0, y: 0 });
  });

  it("puts the arrowhead at the far end", () => {
    const raw = shapeRaw({ ...line, kind: "arrow" }, 3);
    expect(raw.some((p) => p.x < 100 && p.y > 4)).toBe(true);
    expect(raw.some((p) => p.x < 100 && p.y < -4)).toBe(true);
  });

  it("squares boxes with Shift and snaps line angles every 15° when close", () => {
    expect(constrain("rect", { x: 0, y: 0 }, { x: 40, y: 10 }, { square: true, snapAngle: false }).b).toEqual({ x: 40, y: 40 });
    const s = constrain("line", { x: 0, y: 0 }, { x: 50, y: -84 }, { square: false, snapAngle: true });
    expect(s.snapped).toBe(60);
    expect(Math.hypot(s.b.x, s.b.y)).toBeCloseTo(Math.hypot(50, 84));
    expect(constrain("line", { x: 0, y: 0 }, { x: 50, y: -70 }, { square: false, snapAngle: true }).snapped).toBeNull();
    expect(constrain("line", { x: 0, y: 0 }, { x: 50, y: -84 }, { square: false, snapAngle: false }).snapped).toBeNull();
  });

  it("moves one handle, keeping a box's opposite corner", () => {
    expect(shapeHandles(rect)).toHaveLength(4);
    const r = moveHandle(rect, 2, { x: 120, y: 80 });
    expect(shapeHandles(r)[0]).toEqual({ x: 0, y: 0 });
    expect(shapeHandles(r)[2]).toEqual({ x: 120, y: 80 });
    expect(moveHandle(line, 0, { x: 10, y: 10 }).a).toEqual({ x: 10, y: 10 });
  });

  it("hits the line, and the inside only when tinted", () => {
    expect(hitShape(rect, 2, { x: 50, y: 1 }, 4)).toBe(true);
    expect(hitShape(rect, 2, { x: 50, y: 25 }, 4)).toBe(false);
    expect(hitShape({ ...rect, fill: "tint" }, 2, { x: 50, y: 25 }, 4)).toBe(true);
    expect(hitShape({ ...rect, kind: "ellipse", fill: "tint" }, 2, { x: 2, y: 2 }, 0)).toBe(false);
  });

  it("snaps to nearby stroke ends and shape corners", () => {
    const s = shapeStroke("s1", rect, shapePen("carbon", 3));
    const pts = inkPoints([s], "other");
    expect(snapToPoint({ x: 103, y: 48 }, pts, 6)).toEqual({ x: 100, y: 50 });
    expect(snapToPoint({ x: 120, y: 48 }, pts, 6)).toBeNull();
    expect(inkPoints([s], "s1")).toHaveLength(0);
  });

  it("measures in millimetres", () => {
    expect(measure(line)).toMatch(/ mm$/);
    expect(measure(rect)).toMatch(/ × .* mm$/);
  });

  it("becomes plain ink where the pixel eraser cuts it", () => {
    const s = shapeStroke("s1", line, shapePen("carbon", 3));
    const pieces = eraseStroke(s, [{ x: 50, y: -10 }, { x: 50, y: 10 }], 4, () => crypto.randomUUID())!;
    expect(pieces).toHaveLength(2);
    expect(pieces.every((p) => p.shape === undefined)).toBe(true);
  });

  it("reads shapes back, rejecting nonsense", () => {
    expect(parseShape({ kind: "arrow", a: [1, 2], b: [3, 4], fill: "tint" })).toEqual({ kind: "arrow", a: { x: 1, y: 2 }, b: { x: 3, y: 4 }, fill: "tint" });
    expect(parseShape({ kind: "star", a: [1, 2], b: [3, 4] })).toBeNull();
    expect(parseShape({ kind: "line", a: [1], b: [3, 4] })).toBeNull();
  });

  it("is saved and read back with its geometry", () => {
    const s = shapeStroke("s1", { ...rect, fill: "tint" }, shapePen("oxblood", 3));
    const r = readPage(serializePage({ id: "p", size: "a4", sheets: 1, strokes: [s] }), "p");
    expect(r.kind).toBe("ok");
    const back = r.kind === "ok" ? r.page.strokes[0]! : null;
    expect(back?.shape).toEqual({ ...rect, fill: "tint" });
  });

  it("moves with its ink, and is reshaped as one undo step", () => {
    const s = shapeStroke("s1", line, shapePen("carbon", 3));
    const d = new PageDoc({ id: "p", size: "a4", sheets: 1, strokes: [s] });
    d.move(["s1"], 10, 20);
    expect(d.strokes[0]!.shape!.a).toEqual({ x: 10, y: 20 });
    const moved = d.strokes[0]!;
    d.edit([shapeStroke("s1", moveHandle(moved.shape!, 1, { x: 300, y: 20 }), moved.pen)]);
    expect(d.strokes[0]!.shape!.b).toEqual({ x: 300, y: 20 });
    d.undo();
    expect(d.strokes[0]!.shape!.b).toEqual({ x: 110, y: 20 });
  });
});

describe("rotated shapes", () => {
  const box: Shape = { kind: "rect", a: { x: 0, y: 0 }, b: { x: 100, y: 50 }, fill: "none", rot: Math.PI / 2 };
  it("a quarter-turned rectangle stands on end about its centre", () => {
    const raw = shapeRaw(box, 2);
    const xs = raw.map((p) => p.x), ys = raw.map((p) => p.y);
    expect(Math.min(...xs)).toBeCloseTo(25, 6);
    expect(Math.max(...xs)).toBeCloseTo(75, 6);
    expect(Math.min(...ys)).toBeCloseTo(-25, 6);
    expect(Math.max(...ys)).toBeCloseTo(75, 6);
  });
  it("hits its turned edge, not where its corner used to be", () => {
    expect(hitShape(box, 2, { x: 25, y: 10 }, 1)).toBe(true);
    expect(hitShape(box, 2, { x: 0, y: 0 }, 1)).toBe(false);
  });
  it("tinted: inside follows the turn", () => {
    const t: Shape = { ...box, fill: "tint" };
    expect(hitShape(t, 2, { x: 50, y: -15 }, 0)).toBe(true);
    expect(hitShape(t, 2, { x: 90, y: 25 }, 0)).toBe(false);
  });
  it("its handles are the turned corners, and dragging one keeps the opposite corner", () => {
    const h = shapeHandles(box);
    const moved = moveHandle(box, 2, { x: h[2]!.x + 10, y: h[2]!.y + 10 });
    const h2 = shapeHandles(moved);
    expect(h2[0]!.x).toBeCloseTo(h[0]!.x, 6);
    expect(h2[0]!.y).toBeCloseTo(h[0]!.y, 6);
    expect(moved.rot).toBe(box.rot);
  });
  it("keeps its turn in a file", () => {
    expect(parseShape({ kind: "rect", a: [0, 0], b: [100, 50], fill: "none", rot: 0.25 })?.rot).toBe(0.25);
    expect(parseShape({ kind: "rect", a: [0, 0], b: [100, 50], fill: "none", rot: "x" })?.rot).toBeUndefined();
  });
});
