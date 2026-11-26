import { describe, expect, it } from "vitest";
import { localDateKey } from "./date";
import { PageDoc } from "./pageDoc";
import { parsePage, serializePage } from "./serialize";
import type { Page, Stroke } from "./types";
import { BUILTINS } from "../pens/builtins";
import { line } from "../engine/testing/synth";

const r3 = (v: number) => Math.round(v * 1000) / 1000;
function stroke(id: string, y = 0): Stroke {
  const raw = line([0, y], [50, y + 5], 8, { p: 0.5 }).map((s) => ({ x: r3(s.x), y: r3(s.y), p: r3(s.p), t: r3(s.t) }));
  return { id, raw, pen: structuredClone(BUILTINS[0]!), seed: 1 };
}
const ids = (d: PageDoc) => d.strokes.map((s) => s.id);

describe("localDateKey", () => {
  it("uses local time and zero-pads", () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("PageDoc", () => {
  it("adds, undoes and redoes, bumping the version each time", () => {
    const d = new PageDoc({ date: "2026-11-25", strokes: [] });
    const v0 = d.version;
    d.add(stroke("A"));
    const v1 = d.version;
    expect(d.undo()).toBe(true);
    expect(d.strokes).toHaveLength(0);
    expect(d.canRedo()).toBe(true);
    const v2 = d.version;
    expect(d.redo()).toBe(true);
    expect(ids(d)).toEqual(["A"]);
    expect(v1).toBeGreaterThan(v0);
    expect(v2).toBeGreaterThan(v1);
    expect(d.version).toBeGreaterThan(v2);
  });

  it("puts erased strokes back in their original order on undo", () => {
    const d = new PageDoc({ date: "x", strokes: [] });
    for (const id of ["A", "B", "C", "D"]) d.add(stroke(id));
    d.remove(["B", "C"]);
    expect(ids(d)).toEqual(["A", "D"]);
    d.undo();
    expect(ids(d)).toEqual(["A", "B", "C", "D"]);
  });

  it("moves strokes and undo restores exact positions, without mutating raw arrays", () => {
    const d = new PageDoc({ date: "x", strokes: [stroke("A"), stroke("B", 20)] });
    const before = structuredClone(d.strokes[0]!.raw);
    const rawRef = d.strokes[0]!.raw;
    d.move(["A"], 5, -2);
    d.strokes[0]!.raw.forEach((s, i) => {
      expect(s.x).toBeCloseTo(before[i]!.x + 5, 9);
      expect(s.y).toBeCloseTo(before[i]!.y - 2, 9);
    });
    expect(d.strokes[1]!.raw[0]!.y).toBe(20);
    expect(rawRef).toEqual(before);
    d.undo();
    d.strokes[0]!.raw.forEach((s, i) => {
      expect(s.x).toBeCloseTo(before[i]!.x, 9);
      expect(s.y).toBeCloseTo(before[i]!.y, 9);
    });
  });

  it("clears redo when something new happens", () => {
    const d = new PageDoc({ date: "x", strokes: [] });
    d.add(stroke("A"));
    d.undo();
    d.add(stroke("B"));
    expect(d.canRedo()).toBe(false);
  });

  it("ignores removing strokes that do not exist", () => {
    const d = new PageDoc({ date: "x", strokes: [stroke("A")] });
    const v = d.version;
    d.remove(["missing"]);
    expect(d.version).toBe(v);
    expect(d.canUndo()).toBe(false);
  });
});

describe("serialization", () => {
  it("round-trips a page", () => {
    const page: Page = { date: "2026-11-25", strokes: [stroke("A"), stroke("B", 30)] };
    expect(parsePage(serializePage(page), "2026-11-25")).toEqual(page);
  });

  it("never throws on junk and keeps good strokes", () => {
    expect(parsePage("garbage", "d")).toEqual({ date: "d", strokes: [] });
    const good = JSON.parse(serializePage({ date: "d", strokes: [stroke("A")] }));
    good.strokes.push({ id: 5, raw: [1, 2, 3] }, { id: "C", raw: [1, 2, 3, 4], pen: { renderer: "laser" } });
    const parsed = parsePage(JSON.stringify(good), "d");
    expect(parsed.strokes.map((s) => s.id)).toEqual(["A"]);
  });
});
