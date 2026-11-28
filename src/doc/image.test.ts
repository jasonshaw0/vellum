import { describe, expect, it } from "vitest";
import { eraseStroke } from "./erase";
import { eraserHits } from "./hit";
import { imageAt, imageCorners, imageRaw, imageStroke, parseImage, type ImageGeom } from "./image";
import { readPage, serializePage } from "./serialize";

const geom: ImageGeom = { asset: "ab12.png", mime: "image/png", a: { x: 100, y: 100 }, b: { x: 300, y: 200 }, rot: 0, flipX: false, flipY: false };

describe("images", () => {
  it("corners are the box when not rotated, turned about the centre when rotated", () => {
    expect(imageCorners(geom)).toEqual([{ x: 100, y: 100 }, { x: 300, y: 100 }, { x: 300, y: 200 }, { x: 100, y: 200 }]);
    const c = imageCorners({ ...geom, rot: Math.PI / 2 });
    // A quarter turn about (200, 150): the 200×100 box stands 100×200.
    const xs = c.map((p) => p.x), ys = c.map((p) => p.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(100, 6);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(200, 6);
  });

  it("its outline closes on itself", () => {
    const raw = imageRaw(geom);
    expect(raw.length).toBeGreaterThan(100);
    expect(raw[0]).toMatchObject({ x: raw.at(-1)!.x, y: raw.at(-1)!.y });
  });

  it("is placed to fit, keeping its shape, centred", () => {
    const g = imageAt("x.png", "image/png", 2000, 1000, { x: 500, y: 400 }, 600);
    expect(g.b.x - g.a.x).toBeCloseTo(600, 6);
    expect(g.b.y - g.a.y).toBeCloseTo(300, 6);
    expect((g.a.x + g.b.x) / 2).toBeCloseTo(500, 6);
    expect((g.a.y + g.b.y) / 2).toBeCloseTo(400, 6);
    const small = imageAt("x.png", "image/png", 200, 100, { x: 0, y: 0 }, 600);
    expect(small.b.x - small.a.x).toBe(200);
  });

  it("reads only sound geometry", () => {
    expect(parseImage({ ...geom, a: [100, 100], b: [300, 200] })).toEqual(geom);
    expect(parseImage({ ...geom, asset: "", a: [1, 2], b: [3, 4] })).toBeNull();
    expect(parseImage({ ...geom, a: [Number.NaN, 2], b: [3, 4] })).toBeNull();
    expect(parseImage(null)).toBeNull();
  });

  it("saves with the note (format v4)", () => {
    const s = imageStroke("img", { ...geom, rot: 0.5, flipX: true });
    const json = serializePage({ id: "p", size: "a4", sheets: 1, strokes: [s] });
    expect(JSON.parse(json).version).toBe(4);
    const r = readPage(json, "p");
    expect(r.kind === "ok" && r.page.strokes[0]!.image).toEqual({ ...geom, rot: 0.5, flipX: true });
  });

  it("the pixel eraser leaves images alone; the stroke eraser takes one only from inside", () => {
    const s = imageStroke("img", geom);
    expect(eraseStroke(s, [{ x: 100, y: 150 }, { x: 300, y: 150 }], 5, () => "n")).toBeNull();
    const target = { id: "img", geom: { points: s.raw.map((q) => ({ ...q, w: 1 })), bbox: { minX: 100, minY: 100, maxX: 300, maxY: 200 } }, poly: imageCorners(geom) };
    expect(eraserHits([target], [{ x: 95, y: 150 }, { x: 99, y: 150 }], 5)).toEqual([]);
    expect(eraserHits([target], [{ x: 200, y: 150 }], 5)).toEqual(["img"]);
  });
});
