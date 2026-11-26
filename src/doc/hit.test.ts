import { describe, expect, it } from "vitest";
import { eraserHits, lassoSelect, selectionBounds, type HitTarget } from "./hit";
import { bboxOf } from "../engine/pipeline";
import { resample } from "../engine/geometry";
import { line } from "../engine/testing/synth";
import type { StrokePoint } from "../engine/types";

function target(id: string, from: [number, number], to: [number, number], w = 2): HitTarget {
  const points: StrokePoint[] = resample(line(from, to, 2), 1).map((q) => ({ ...q, w }));
  return { id, geom: { points, bbox: bboxOf(points) } };
}

describe("eraserHits", () => {
  const h = target("h", [0, 0], [100, 0]);
  it("hits a stroke within radius + half width", () => {
    expect(eraserHits([h], [{ x: 50, y: 3 }], 2)).toEqual(["h"]);
    expect(eraserHits([h], [{ x: 50, y: 10 }], 2)).toEqual([]);
  });
  it("returns only the strokes the path crosses", () => {
    const a = target("a", [0, 0], [100, 0]);
    const b = target("b", [0, 50], [100, 50]);
    const c = target("c", [0, 100], [100, 100]);
    expect(eraserHits([a, b, c], [{ x: 50, y: -10 }, { x: 50, y: 60 }], 2).sort()).toEqual(["a", "b"]);
  });
});

describe("lassoSelect", () => {
  const square = [{ x: -10, y: -10 }, { x: 60, y: -10 }, { x: 60, y: 10 }, { x: -10, y: 10 }];
  it("selects strokes at least half inside", () => {
    expect(lassoSelect([target("half", [0, 0], [100, 0])], square)).toEqual(["half"]);
    expect(lassoSelect([target("quarter", [35, 0], [135, 0])], square)).toEqual([]);
  });
  it("selects nothing for degenerate lassos", () => {
    const t = [target("a", [0, 0], [10, 0])];
    const p = { x: 0, y: 0 }, q = { x: 10, y: 0 };
    for (const poly of [[], [p], [p, q], [p, q, { x: 20, y: 0 }]]) expect(lassoSelect(t, poly)).toEqual([]);
  });
});

describe("selectionBounds", () => {
  it("is the union of the selected bboxes", () => {
    const a = target("a", [0, 0], [10, 0]);
    const b = target("b", [50, 50], [60, 50]);
    expect(selectionBounds([a, b], ["a", "b"])).toEqual({ minX: -1, minY: -1, maxX: 61, maxY: 51 });
    expect(selectionBounds([a, b], [])).toBeNull();
  });
});
