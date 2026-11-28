import { describe, expect, it } from "vitest";
import { parseAxes } from "./axes";
import { line } from "../engine/testing/synth";
import { BUILTINS } from "../pens/builtins";
import { imageStroke } from "./image";
import { shapePen, shapeStroke, type Shape } from "./shapes";
import { IDENTITY, applyPoint, transformStrokes, type Transform } from "./transform";
import type { Stroke } from "./types";

const ink: Stroke = { id: "i", raw: line([10, 10], [110, 10], 20, { p: 0.5 }), pen: { ...structuredClone(BUILTINS[1]!), size: 3, taper: { start: 4, end: 6 } }, seed: 1, hand: 2 };
const t = (o: Partial<Transform>): Transform => ({ ...IDENTITY, ...o });

describe("transforms", () => {
  it("identity changes nothing", () => {
    expect(transformStrokes([ink], IDENTITY)).toEqual([ink]);
  });

  it("scaling doubles distances from the pivot, and the ink's width", () => {
    const [s] = transformStrokes([ink], t({ pivot: { x: 10, y: 10 }, scale: 2 }));
    expect(s!.raw.at(-1)).toMatchObject({ x: 210, y: 10 });
    expect(s!.pen.size).toBe(6);
    expect(s!.pen.taper).toEqual({ start: 8, end: 12 });
    expect(s!.hand).toBe(1);
    expect(s!.id).toBe("i");
  });

  it("turns about the pivot", () => {
    const p = applyPoint(t({ rot: Math.PI / 2 }), { x: 1, y: 0 });
    expect(p.x).toBeCloseTo(0, 9);
    expect(p.y).toBeCloseTo(1, 9);
  });

  it("flipping twice is no flip", () => {
    const flip = t({ pivot: { x: 60, y: 10 }, flipX: true });
    const once = transformStrokes([ink], flip);
    expect(once[0]!.raw[0]!.x).toBeCloseTo(110, 9);
    const twice = transformStrokes(once, flip);
    twice[0]!.raw.forEach((q, i) => expect(q.x).toBeCloseTo(ink.raw[i]!.x, 9));
  });

  it("a box shape keeps its size, turns, and flips its turn", () => {
    const rect: Shape = { kind: "rect", a: { x: 0, y: 0 }, b: { x: 100, y: 50 }, fill: "none" };
    const s = shapeStroke("r", rect, shapePen("carbon", 2));
    const [r] = transformStrokes([s], t({ pivot: { x: 50, y: 25 }, rot: 0.3, scale: 2 }));
    expect(r!.shape!.rot).toBeCloseTo(0.3, 9);
    expect(r!.shape!.b.x - r!.shape!.a.x).toBeCloseTo(200, 9);
    expect(r!.pen.size).toBe(4);
    const [f] = transformStrokes([r!], t({ pivot: { x: 50, y: 25 }, flipX: true }));
    expect(f!.shape!.rot).toBeCloseTo(-0.3, 9);
  });

  it("a line's ends move with the transform", () => {
    const s = shapeStroke("l", { kind: "line", a: { x: 0, y: 0 }, b: { x: 10, y: 0 }, fill: "none" }, shapePen("carbon", 2));
    const [l] = transformStrokes([s], t({ rot: Math.PI }));
    expect(l!.shape!.b.x).toBeCloseTo(-10, 9);
  });

  it("an image flips its picture and turns", () => {
    const img = imageStroke("m", { asset: "a.png", mime: "image/png", a: { x: 0, y: 0 }, b: { x: 40, y: 20 }, rot: 0, flipX: false, flipY: false });
    const [m] = transformStrokes([img], t({ pivot: { x: 20, y: 10 }, flipX: true, rot: 0.5 }));
    expect(m!.image!.flipX).toBe(true);
    expect(m!.image!.rot).toBeCloseTo(0.5, 9);
    expect(m!.raw.length).toBeGreaterThan(10);
    const [back] = transformStrokes([m!], t({ pivot: { x: 20, y: 10 }, rot: -0.5 }));
    const [m2] = transformStrokes([back!], t({ pivot: { x: 20, y: 10 }, flipX: true }));
    expect(m2!.image!.flipX).toBe(false);
  });

  it("axes stay upright and never flip; they move and grow", () => {
    const ax = shapeStroke("a", { kind: "axes", a: { x: 0, y: 0 }, b: { x: 100, y: 60 }, fill: "none", axes: parseAxes({ x: [-3, 7] }) }, shapePen("carbon", 2));
    const [a] = transformStrokes([ax], t({ pivot: { x: 0, y: 0 }, rot: Math.PI, scale: 2, flipX: true, dx: 5 }));
    expect(a!.shape!.rot).toBeUndefined();
    expect(a!.shape!.b.x - a!.shape!.a.x).toBeCloseTo(200, 9);
    expect(a!.shape!.b.y - a!.shape!.a.y).toBeCloseTo(120, 9);
    expect(a!.shape!.axes).toEqual(parseAxes({ x: [-3, 7] }));
  });

  it("translation moves everything", () => {
    const [s] = transformStrokes([ink], t({ dx: 5, dy: -3 }));
    expect(s!.raw[0]).toMatchObject({ x: 15, y: 7 });
  });
});
