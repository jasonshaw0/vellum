import { describe, expect, it } from "vitest";
import { line } from "../engine/testing/synth";
import { BUILTINS } from "../pens/builtins";
import { eraseStroke, settle } from "./erase";
import { PageDoc } from "./pageDoc";
import { readPage, serializePage } from "./serialize";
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

describe("erasing engine-2 strokes", () => {
  it("pieces keep the hand scale and lie where the stroke was drawn", () => {
    const pen = { ...structuredClone(BUILTINS[1]!), engine: 2 as const, cleanup: { strength: 0.6, hooks: true, loops: false } };
    const s: Stroke = { id: "e", raw: line([0, 100], [200, 130], 120, { p: 0.5, jitter: 1.2 }), pen, seed: 1, hand: 2.5 };
    const drawn = settle(s).raw;
    const pieces = eraseStroke(s, [{ x: 100, y: 90 }, { x: 100, y: 140 }], 4, newId)!;
    expect(pieces.length).toBe(2);
    for (const p of pieces) {
      expect(p.hand).toBe(2.5);
      for (const q of p.raw) expect(Math.min(...drawn.map((d) => Math.hypot(d.x - q.x, d.y - q.y)))).toBeLessThan(0.5);
    }
  });
  it("settles at the zoom the stroke was written at", () => {
    const pen = { ...structuredClone(BUILTINS[1]!), engine: 2 as const, stabiliser: { method: { kind: "pulledString" as const, length: 6 }, catchUp: false }, cleanup: { strength: 0 } };
    const raw = line([0, 0], [100, 20], 100, { jitter: 1 });
    expect(settle({ id: "a", raw, pen, seed: 1, hand: 4 }).raw).not.toEqual(settle({ id: "a", raw, pen, seed: 1 }).raw);
  });
});

describe("restyle keeps the hand scale", () => {
  it("with and without one", () => {
    const d = new PageDoc({ id: "p", size: "a4", sheets: 1, strokes: [{ ...stroke("a"), hand: 2 }, stroke("b", 50)] });
    d.restyle(["a", "b"], structuredClone(BUILTINS[0]!));
    expect(d.strokes[0]!.hand).toBe(2);
    expect(d.strokes[1]!.hand).toBeUndefined();
  });
});

describe("erased pieces after a reload", () => {
  it("draw exactly as before saving, and erase again without changing", () => {
    const pen = { ...structuredClone(BUILTINS[1]!), engine: 2 as const, cleanup: { strength: 0.35, hooks: true, loops: false } };
    // An L: down, then a short tail to the right that the eraser leaves on its own.
    const down = line([0, 0], [0, 60], 60, { p: 0.5 });
    const across = line([0, 60], [40, 60], 40, { p: 0.5 }).slice(1).map((q) => ({ ...q, t: q.t + 300 }));
    const s: Stroke = { id: "L", raw: [...down, ...across], pen, seed: 1, hand: 1.04 };
    const pieces = eraseStroke(s, [{ x: 10, y: 50 }, { x: 10, y: 70 }], 3, newId)!;
    const page = { id: "p", size: "a4" as const, sheets: 1, strokes: pieces };
    const r = readPage(serializePage(page), "p");
    expect(r.kind).toBe("ok");
    const back = r.kind === "ok" ? r.page.strokes : [];
    back.forEach((b, i) => expect(settle(b).raw.length).toBe(settle(pieces[i]!).raw.length));
    back.forEach((b) => expect(settle(b).raw).toEqual(b.raw.map((q) => ({ ...q }))));
  });
});
