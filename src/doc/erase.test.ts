import { describe, expect, it } from "vitest";
import { line } from "../engine/testing/synth";
import { BUILTINS } from "../pens/builtins";
import { eraseStroke, settle } from "./erase";
import { PageDoc } from "./pageDoc";
import type { Stroke } from "./types";

function stroke(id: string, y = 100): Stroke {
  return { id, raw: line([0, y], [200, y], 40, { p: 0.5 }), pen: structuredClone(BUILTINS[1]!), seed: 1 };
}
let n = 0;
const newId = () => `piece${++n}`;

describe("eraseStroke", () => {
  it("leaves a stroke the eraser misses alone", () => {
    expect(eraseStroke(stroke("a"), [{ x: 100, y: 160 }], 6, newId)).toBeNull();
  });

  it("cuts a gap where the eraser crosses, leaving a piece either side", () => {
    const pieces = eraseStroke(stroke("a"), [{ x: 100, y: 80 }, { x: 100, y: 120 }], 6, newId)!;
    expect(pieces).toHaveLength(2);
    const [left, right] = pieces as [Stroke, Stroke];
    const lastX = left.raw[left.raw.length - 1]!.x, firstX = right.raw[0]!.x;
    // The gap is about the eraser's width (plus a little of the stroke's).
    expect(lastX).toBeLessThan(95);
    expect(lastX).toBeGreaterThan(85);
    expect(firstX).toBeGreaterThan(105);
    expect(firstX).toBeLessThan(115);
    // Cut ends are square; the stroke's own ends keep their taper.
    expect(left.pen.taper.end).toBe(0);
    expect(right.pen.taper.start).toBe(0);
    expect(left.pen.taper.start).toBe(stroke("a").pen.taper.start);
    expect(new Set(pieces.map((p) => p.id)).size).toBe(2);
  });

  it("erases a stroke whole when the eraser covers it", () => {
    expect(eraseStroke(stroke("a"), [{ x: -10, y: 100 }, { x: 210, y: 100 }], 8, newId)).toEqual([]);
  });

  it("cuts sparse samples where the eraser passes between them", () => {
    const s: Stroke = { ...stroke("a"), raw: line([0, 100], [200, 100], 2, { p: 0.5 }) };
    const pieces = eraseStroke(s, [{ x: 100, y: 90 }, { x: 100, y: 110 }], 5, newId)!;
    expect(pieces).toHaveLength(2);
  });

  it("drops crumbs too short to draw", () => {
    const pieces = eraseStroke(stroke("a"), [{ x: 1, y: 100 }, { x: 196, y: 100 }], 3, newId)!;
    expect(pieces).toEqual([]);
  });

  it("gives pieces settled samples and a pen that does not move them again", () => {
    const s = stroke("a");
    const [piece] = eraseStroke(s, [{ x: 180, y: 90 }, { x: 180, y: 110 }], 4, newId)!;
    expect(piece!.pen.stabiliser.method.kind).toBe("none");
    expect(piece!.pen.cleanup.strength).toBe(0);
    expect(settle(piece!).raw).toBe(piece!.raw);
  });
});

describe("PageDoc.replace", () => {
  it("puts pieces where the stroke was, and undo brings it back in order", () => {
    const d = new PageDoc({ id: "p", size: "a4", sheets: 1, strokes: [stroke("a"), stroke("b", 200), stroke("c", 300)] });
    const b = d.strokes[1]!;
    d.replace([
      { id: "b", after: [{ ...b, id: "b1" }, { ...b, id: "b2" }] },
      { id: "a", after: [] },
    ]);
    expect(d.strokes.map((s) => s.id)).toEqual(["b1", "b2", "c"]);
    d.undo();
    expect(d.strokes.map((s) => s.id)).toEqual(["a", "b", "c"]);
    d.redo();
    expect(d.strokes.map((s) => s.id)).toEqual(["b1", "b2", "c"]);
  });
});
