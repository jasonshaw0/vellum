import { describe, expect, it } from "vitest";
import { localDateKey } from "./date";
import { PageDoc } from "./pageDoc";
import { readPage, serializePage } from "./serialize";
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
    const d = new PageDoc({ id: "p", size: "a4", sheets: 1, strokes: [] });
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

  it("restyles strokes with another pen, keeping raw samples and order; undo restores the old pen", () => {
    const d = new PageDoc({ id: "p", size: "a4", sheets: 1, strokes: [stroke("A"), stroke("B", 20), stroke("C", 40)] });
    const raw = d.strokes[1]!.raw;
    const fountain = structuredClone(BUILTINS.find((b) => b.renderer === "nib")!);
    d.restyle(["B"], fountain);
    expect(ids(d)).toEqual(["A", "B", "C"]);
    expect(d.strokes[1]!.pen.renderer).toBe("nib");
    expect(d.strokes[1]!.raw).toBe(raw);
    expect(d.strokes[0]!.pen.renderer).toBe(BUILTINS[0]!.renderer);
    d.undo();
    expect(d.strokes[1]!.pen).toEqual(BUILTINS[0]);
    d.redo();
    expect(d.strokes[1]!.pen.renderer).toBe("nib");
  });

  it("puts erased strokes back in their original order on undo", () => {
    const d = new PageDoc({ id: "x", size: "a4", sheets: 1, strokes: [] });
    for (const id of ["A", "B", "C", "D"]) d.add(stroke(id));
    d.remove(["B", "C"]);
    expect(ids(d)).toEqual(["A", "D"]);
    d.undo();
    expect(ids(d)).toEqual(["A", "B", "C", "D"]);
  });

  it("moves strokes and undo restores exact positions, without mutating raw arrays", () => {
    const d = new PageDoc({ id: "x", size: "a4", sheets: 1, strokes: [stroke("A"), stroke("B", 20)] });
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
    const d = new PageDoc({ id: "x", size: "a4", sheets: 1, strokes: [] });
    d.add(stroke("A"));
    d.undo();
    d.add(stroke("B"));
    expect(d.canRedo()).toBe(false);
  });

  it("ignores removing strokes that do not exist", () => {
    const d = new PageDoc({ id: "x", size: "a4", sheets: 1, strokes: [stroke("A")] });
    const v = d.version;
    d.remove(["missing"]);
    expect(d.version).toBe(v);
    expect(d.canUndo()).toBe(false);
  });
});

describe("serialization", () => {
  it("keeps a PDF note's sheet specs and writes it as v4; plain notes stay v3", () => {
    const sheetSpecs = [{ h: 630, pdf: { asset: "abc.pdf", page: 0, rect: { x: 0, y: 0, w: 1000, h: 630 } } }, { h: 1449 }];
    const page: Page = { id: "p", size: "a4", sheets: 2, strokes: [stroke("A")], sheetSpecs };
    const json = serializePage(page);
    expect(JSON.parse(json).version).toBe(4);
    expect(readPage(json, "p")).toEqual({ kind: "ok", page });
    expect(JSON.parse(serializePage({ id: "p", size: "a4", sheets: 1, strokes: [] })).version).toBe(3);
  });

  it("drops bad sheet specs, and specs on infinite paper", () => {
    const j = JSON.parse(serializePage({ id: "p", size: "a4", sheets: 1, strokes: [], sheetSpecs: [{ h: 500 }] }));
    j.sheetSpecs = [{ h: -3 }, "x", { h: 700, pdf: { asset: 5 } }];
    const r = readPage(JSON.stringify(j), "p");
    expect(r.kind === "ok" && r.page.sheetSpecs).toEqual([{ h: 700 }]);
    j.size = "infinite";
    j.sheetSpecs = [{ h: 700 }];
    const r2 = readPage(JSON.stringify(j), "p");
    expect(r2.kind === "ok" && r2.page.sheetSpecs).toBeUndefined();
  });

  it("a PageDoc exposes the layout", () => {
    const sheetSpecs = [{ h: 630 }];
    const d = new PageDoc({ id: "p", size: "letter", sheets: 1, strokes: [], sheetSpecs });
    expect(d.layout).toEqual({ size: "letter", specs: sheetSpecs });
    expect(d.toPage().sheetSpecs).toEqual(sheetSpecs);
  });

  it("keeps the hand scale a stroke was written at, to 3 decimals", () => {
    const page: Page = { id: "p", size: "a4", sheets: 1, strokes: [{ ...stroke("A"), hand: 1.23456 }] };
    const r = readPage(serializePage(page), "p");
    expect(r.kind === "ok" && r.page.strokes[0]!.hand).toBe(1.235);
  });

  it("drops a hand scale that isn't a positive number, and clamps a huge one", () => {
    for (const hand of [-1, 0, "x", null]) {
      const j = JSON.parse(serializePage({ id: "p", size: "a4", sheets: 1, strokes: [stroke("A")] }));
      j.strokes[0].hand = hand;
      const r = readPage(JSON.stringify(j), "p");
      expect(r.kind === "ok" && r.page.strokes[0]!.hand).toBeUndefined();
    }
    const j = JSON.parse(serializePage({ id: "p", size: "a4", sheets: 1, strokes: [stroke("A")] }));
    j.strokes[0].hand = 90000;
    const r = readPage(JSON.stringify(j), "p");
    expect(r.kind === "ok" && r.page.strokes[0]!.hand).toBe(1000);
  });

  it("keeps engine 2 on a stroke's pen snapshot", () => {
    const s = { ...stroke("A") };
    s.pen = { ...s.pen, engine: 2 };
    const r = readPage(serializePage({ id: "p", size: "a4", sheets: 1, strokes: [s] }), "p");
    expect(r.kind === "ok" && r.page.strokes[0]!.pen.engine).toBe(2);
  });

  it("round-trips a page in format v3", () => {
    const page: Page = { id: "p1", size: "a4", sheets: 1, strokes: [stroke("A"), stroke("B", 30)] };
    const json = serializePage(page);
    expect(JSON.parse(json).version).toBe(3);
    expect(readPage(json, "p1")).toEqual({ kind: "ok", page });
  });

  it("gives the same text on a repeat save, and reflects a changed stroke", () => {
    const d = new PageDoc({ id: "p", size: "a4", sheets: 1, strokes: [stroke("A"), stroke("B", 20)] });
    const first = serializePage(d.toPage());
    expect(serializePage(d.toPage())).toBe(first);
    d.move(["B"], 0, 10);
    const moved = readPage(serializePage(d.toPage()), "p");
    expect(moved.kind === "ok" && moved.page.strokes[1]!.raw[0]!.y).toBe(30);
  });

  it("calls junk unreadable and keeps good strokes", () => {
    expect(readPage("garbage", "p")).toEqual({ kind: "unreadable" });
    expect(readPage("[1,2]", "p")).toEqual({ kind: "unreadable" });
    const good = JSON.parse(serializePage({ id: "p", size: "a4", sheets: 1, strokes: [stroke("A")] }));
    good.strokes.push({ id: 5, raw: [1, 2, 3] }, { id: "C", raw: [1, 2, 3, 4], pen: { renderer: "laser" } });
    const r = readPage(JSON.stringify(good), "p");
    expect(r.kind === "ok" && r.page.strokes.map((s) => s.id)).toEqual(["A"]);
  });

  it("reads old day pages (v1) under the given id", () => {
    const v1 = JSON.parse(serializePage({ id: "x", size: "a4", sheets: 1, strokes: [stroke("A")] }));
    delete v1.id;
    v1.version = 1;
    v1.date = "2026-11-25";
    const r = readPage(JSON.stringify(v1), "day-2026-11-25");
    expect(r.kind).toBe("ok");
    expect(r.kind === "ok" && r.page.id).toBe("day-2026-11-25");
  });

  it("opens notes from before sheets as one infinite sheet, scaled to today's page width", () => {
    const v2 = JSON.parse(serializePage({ id: "x", size: "a4", sheets: 1, strokes: [stroke("A", 100)] }));
    v2.version = 2;
    delete v2.size;
    delete v2.sheets;
    v2.strokes[0].pen.color = "#1b2a4a";
    delete v2.strokes[0].pen.ink;
    const r = readPage(JSON.stringify(v2), "x");
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    expect(r.page.size).toBe("infinite");
    expect(r.page.strokes[0]!.raw[0]!.y).toBeCloseTo(70);
    expect(r.page.strokes[0]!.pen.ink).toBe("navy");
  });

  it("marks pages from a newer Vellum", () => {
    expect(readPage(JSON.stringify({ version: 5, strokes: [] }), "p").kind).toBe("newer");
  });
});
