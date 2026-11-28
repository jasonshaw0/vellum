import { beforeEach, describe, expect, it } from "vitest";
import { HAND_REF, PAGE_WIDTH } from "../../engine/constants";
import { PageDoc } from "../../doc/pageDoc";
import { lastLine } from "../../doc/sheets";
import type { Stroke } from "../../doc/types";
import { buildStroke } from "../../engine/pipeline";
import type { RawSample } from "../../engine/types";
import { createPresetStore } from "../../pens/store";
import type { PenPreset } from "../../pens/types";
import type { PreparedStroke } from "../../render/prepared";
import { parseSettings } from "../../settings/parse";
import type { Settings } from "../../settings/types";
import { lineOf } from "../../view/zoomBox";
import { pageToScreen } from "../../view/mapper";
import { NotebookController, STORAGE, rotateHandleAt } from "./controller.svelte";
import { readPage, serializePage } from "../../doc/serialize";

// Geometry without Path2D, so strokes can be hit-tested in node.
const prepare = (s: { raw: RawSample[]; pen: PenPreset; seed: number; id?: string }, final: boolean): PreparedStroke => ({
  id: s.id ?? "",
  geom: buildStroke(s.raw, s.pen, { final }),
  pen: s.pen,
  seed: s.seed,
});

function setup(opts: { readonly?: boolean; strokes?: Stroke[]; size?: "a4" | "infinite"; strip?: boolean; id?: string } = {}) {
  /** The note's files (images), in memory. */
  const files = new Map<string, Uint8Array>();
  const store = new Map<string, string>();
  // Most tests write in the strip; it is off by default in the app.
  store.set(STORAGE.strip, opts.strip === false ? "0" : "1");
  let current: Settings = parseSettings({ version: 2 });
  const settings = {
    get current() {
      return current;
    },
    update(fn: (s: Settings) => void) {
      const next = structuredClone(current);
      fn(next);
      current = next;
    },
  };
  const doc = new PageDoc({ id: opts.id ?? "n1", size: opts.size ?? "a4", sheets: 1, strokes: opts.strokes ?? [] });
  let saves = 0;
  const opened: string[] = [];
  const c = new NotebookController({
    doc,
    readonly: opts.readonly ?? false,
    settings,
    pens: createPresetStore(null),
    storage: { load: (k) => store.get(k) ?? null, save: (k, v) => void store.set(k, v) },
    changed: () => saves++,
    open: (w) => opened.push(w),
    prepare,
    viewport: { w: 1440, h: 900 },
    loadAsset: async (name) => files.get(name) ?? null,
    saveAsset: async (name, data) => void files.set(name, data),
  });
  return { c, doc, settings, store, opened, files, saves: () => saves };
}

/** A pen stroke through the strip, in screen pixels. */
function penStroke(c: NotebookController, pts: [number, number][]) {
  const s = (x: number, y: number, t: number): RawSample => ({ ...c.toPage(x, y), p: 0.5, t });
  // As the pen capture does: ask first (which also picks the view the gesture maps through).
  if (!c.accept(pts[0]![0], pts[0]![1])) return;
  c.router.onStart(s(pts[0]![0], pts[0]![1], 0));
  c.router.onMove(pts.slice(1).map(([x, y], i) => s(x, y, (i + 1) * 8)), []);
  c.router.onEnd();
}

function stripPoint(c: NotebookController, fx: number, fy: number): [number, number] {
  const r = c.stripRect;
  return [r.x + fx * r.w, r.y + fy * r.h];
}

describe("NotebookController", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));

  it("writes a stroke in the strip with the tool's pen, and undo/redo it", () => {
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.6), stripPoint(t.c, 0.3, 0.7)]);
    expect(t.doc.strokes).toHaveLength(1);
    expect(t.doc.strokes[0]!.pen.ink).toBe("blue");
    expect(t.saves()).toBe(1);
    expect(t.c.run("undo")).toBe(true);
    expect(t.doc.strokes).toHaveLength(0);
    t.c.run("redo");
    expect(t.doc.strokes).toHaveLength(1);
  });

  it("with the strip out, still writes on the page without moving the strip", () => {
    const box = t.c.box;
    const a = t.c.sheetRect;
    penStroke(t.c, [[a.x + a.w - 200, a.y + 300], [a.x + a.w - 150, a.y + 320]]);
    expect(t.doc.strokes).toHaveLength(1);
    expect(t.c.box).toEqual(box);
    // It landed where the pen was on the page, not magnified through the strip.
    expect(t.doc.strokes[0]!.raw[0]!.x).toBeGreaterThan(t.c.box.x + t.c.box.w);
  });

  it("drags the strip's frame by its handle on the page", () => {
    const h = t.c.boxHandle!;
    const y0 = t.c.box.y;
    penStroke(t.c, [[h.x + h.w / 2, h.y + h.h / 2], [h.x + h.w / 2, h.y + h.h / 2 + 120]]);
    expect(t.c.box.y).toBeGreaterThan(y0);
    expect(t.doc.strokes).toHaveLength(0);
  });

  it("only starts strokes in the writing area", () => {
    const r = t.c.stripRect;
    expect(t.c.accept(r.x + 10, r.y + 10)).toBe(true);
    expect(t.c.accept(r.x + 10, r.y - 4)).toBe(false);
    expect(t.c.accept(2, 2)).toBe(false);
  });

  it("advances when a stroke ends in the zone at the right of the box", () => {
    const x0 = t.c.box.x;
    penStroke(t.c, [stripPoint(t.c, 0.8, 0.6), stripPoint(t.c, 0.9, 0.7)]);
    expect(t.c.box.x).toBeGreaterThan(x0);
  });

  it("picks tools by key and toggles eraser and lasso back to the last pen", () => {
    t.c.run("slot3");
    expect(t.c.tool).toBe("brush");
    t.c.run("eraser");
    expect(t.c.tool).toBe("eraser");
    t.c.run("eraser");
    expect(t.c.tool).toBe("brush");
    t.c.run("slot8");
    expect(t.c.tool).toBe("lasso");
    t.c.run("escape");
    expect(t.c.tool).toBe("brush");
  });

  it("in stroke mode, erases whole strokes the eraser passes over", () => {
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.6), stripPoint(t.c, 0.4, 0.6)]);
    t.c.editItem("eraser", (x) => ({ ...x, mode: "stroke" }) as typeof x);
    t.c.run("slot7");
    penStroke(t.c, [stripPoint(t.c, 0.3, 0.3), stripPoint(t.c, 0.3, 0.9)]);
    expect(t.doc.strokes).toHaveLength(0);
  });

  it("the pixel eraser (the default) cuts a gap, shown live and undone in one step", () => {
    const line = Array.from({ length: 21 }, (_, i) => stripPoint(t.c, 0.1 + i * 0.03, 0.6));
    penStroke(t.c, line);
    const id = t.doc.strokes[0]!.id;
    t.c.run("slot7");
    expect(t.c.eraser?.mode).toBe("pixel");
    const [x, y0] = stripPoint(t.c, 0.4, 0.3), [, y1] = stripPoint(t.c, 0.4, 0.9);
    t.c.accept(x, y0);
    t.c.router.onStart({ ...t.c.toPage(x, y0), p: 0.5, t: 0 });
    t.c.router.onMove([{ ...t.c.toPage(x, y1), p: 0.5, t: 8 }], []);
    // Mid-gesture the page already shows the pieces; the note is not changed yet.
    expect(t.c.prepared).toHaveLength(2);
    expect(t.doc.strokes).toHaveLength(1);
    t.c.router.onEnd();
    expect(t.doc.strokes).toHaveLength(2);
    t.c.run("undo");
    expect(t.doc.strokes.map((s) => s.id)).toEqual([id]);
  });

  it("selects with a rectangle in rectangle mode", () => {
    penStroke(t.c, [stripPoint(t.c, 0.3, 0.6), stripPoint(t.c, 0.35, 0.65)]);
    t.c.editItem("lasso", (x) => ({ ...x, mode: "rect" }) as typeof x);
    t.c.run("lasso");
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.2), stripPoint(t.c, 0.3, 0.5), stripPoint(t.c, 0.5, 0.95)]);
    expect(t.c.liveSelection).toHaveLength(1);
  });

  it("steps the width and picks width presets for the tool in hand", () => {
    t.c.run("slot1");
    const mmOf = (id: string) => (t.settings.current.tools.items.find((x) => x.id === id) as { mm: number }).mm;
    const mm = mmOf("fountain");
    t.c.run("sizeUp");
    expect(mmOf("fountain")).toBeGreaterThan(mm);
    t.c.run("size5");
    expect(mmOf("fountain")).toBe(t.settings.current.tools.sizes.fountain[4]);
    t.c.run("slot7");
    t.c.run("size1");
    expect(mmOf("eraser")).toBe(t.settings.current.tools.sizes.eraser[0]);
    t.c.run("lasso");
    expect(t.c.run("sizeUp")).toBe(false);
  });

  it("goes back to the pen after erasing or moving a selection, when asked to", () => {
    t.c.run("slot2");
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.6), stripPoint(t.c, 0.4, 0.6)]);
    penStroke(t.c, [stripPoint(t.c, 0.6, 0.6), stripPoint(t.c, 0.7, 0.65)]);
    t.c.editItem("eraser", (x) => ({ ...x, backAfter: true }));
    t.c.run("eraser");
    penStroke(t.c, [stripPoint(t.c, 0.3, 0.3), stripPoint(t.c, 0.3, 0.9)]);
    expect(t.c.tool).toBe("fineliner");
    t.c.editItem("lasso", (x) => ({ ...x, backAfter: true }));
    t.c.run("lasso");
    penStroke(t.c, [stripPoint(t.c, 0.55, 0.2), stripPoint(t.c, 0.75, 0.2), stripPoint(t.c, 0.75, 0.95), stripPoint(t.c, 0.55, 0.95), stripPoint(t.c, 0.55, 0.2)]);
    expect(t.c.tool).toBe("lasso");
    penStroke(t.c, [stripPoint(t.c, 0.62, 0.62), stripPoint(t.c, 0.66, 0.62)]);
    expect(t.c.tool).toBe("fineliner");
  });

  it("picks the nth tool of the case with keys 1-9, duplicates included", () => {
    t.settings.update((s) => {
      s.tools.items.splice(1, 0, { id: "f2", kind: "fountain", preset: "builtin:fountain", ink: "oxblood", mm: 1 });
    });
    t.c.run("slot2");
    expect(t.c.activeId).toBe("f2");
    expect(t.c.run("slot9")).toBe(true);
    expect(t.c.tool).toBe("lasso");
  });

  it("draws a shape with the shape tool, picks it with a tap, and reshapes it by a handle", () => {
    t.c.setStrip(false);
    t.c.run("slot6");
    expect(t.c.tool).toBe("shape");
    const r = t.c.sheetRect;
    const P = (fx: number, fy: number): [number, number] => [r.x + r.w * fx, r.y + r.h * fy];
    penStroke(t.c, [P(0.3, 0.3), P(0.45, 0.31), P(0.6, 0.3)]);
    expect(t.doc.strokes).toHaveLength(1);
    const s = t.doc.strokes[0]!;
    expect(s.shape?.kind).toBe("line");
    // Nearly level: snapped to 0°.
    expect(s.shape!.b.y).toBeCloseTo(s.shape!.a.y);
    expect(t.c.handles).toHaveLength(2);
    // Let go of it, then tap it to pick it again.
    t.c.run("escape");
    expect(t.c.handles).toHaveLength(0);
    penStroke(t.c, [P(0.45, 0.3)]);
    expect(t.c.editShape?.id).toBe(s.id);
    // Drag its far end down: one undo step puts it back.
    const end = pageToScreen(t.c.pageT, s.shape!.b);
    penStroke(t.c, [[end.x, end.y], [end.x, end.y + 60]]);
    expect(t.doc.strokes[0]!.shape!.b.y).toBeGreaterThan(s.shape!.b.y + 10);
    t.c.run("undo");
    expect(t.doc.strokes[0]!.shape!.b.y).toBeCloseTo(s.shape!.b.y);
    // Delete removes the picked shape.
    penStroke(t.c, [P(0.45, 0.3)]);
    expect(t.c.run("deleteSelection")).toBe(true);
    expect(t.doc.strokes).toHaveLength(0);
  });

  it("makes a square with Shift, and goes back to the pen after one shape when asked", () => {
    t.c.setStrip(false);
    t.c.run("slot2");
    t.c.editItem("shape", (x) => ({ ...x, shape: "rect", backAfter: true }) as typeof x);
    t.c.run("slot6");
    t.c.shiftHeld = true;
    const r = t.c.sheetRect;
    penStroke(t.c, [[r.x + 200, r.y + 200], [r.x + 400, r.y + 260]]);
    const sh = t.doc.strokes[0]!.shape!;
    expect(Math.abs(sh.b.x - sh.a.x)).toBeCloseTo(Math.abs(sh.b.y - sh.a.y));
    expect(t.c.tool).toBe("fineliner");
  });

  it("draws axes with the defaults from settings, opens their panel, and keeps their ranges when reshaped", () => {
    t.c.setStrip(false);
    t.settings.update((s) => void (s.axes = { ...s.axes, grid: "major" }));
    t.c.editItem("shape", (x) => ({ ...x, shape: "axes" }) as typeof x);
    t.c.run("slot6");
    const r = t.c.sheetRect;
    // Too thin for axes: nothing is drawn.
    penStroke(t.c, [[r.x + 200, r.y + 200], [r.x + 400, r.y + 205]]);
    expect(t.doc.strokes).toHaveLength(0);
    penStroke(t.c, [[r.x + 200, r.y + 200], [r.x + 300, r.y + 260], [r.x + 400, r.y + 320]]);
    expect(t.doc.strokes).toHaveLength(1);
    const s = t.doc.strokes[0]!;
    expect(s.shape?.kind).toBe("axes");
    expect(s.shape!.axes).toMatchObject({ grid: "major", x: [-5, 5] });
    // Picked once drawn: its panel shows beside it.
    expect(t.c.axesPanel?.id).toBe(s.id);
    expect(t.c.editAxes(s.id, { x: [0, 10] })).toBe(true);
    expect(t.c.editAxes(s.id, { y: [3, 1] })).toBe(false);
    expect(t.doc.strokes[0]!.shape!.axes!.x).toEqual([0, 10]);
    // A corner drag reshapes the box, not the ranges.
    const corner = pageToScreen(t.c.pageT, t.c.handles[2]!);
    penStroke(t.c, [[corner.x, corner.y], [corner.x + 80, corner.y + 30]]);
    const after = t.doc.strokes[0]!.shape!;
    expect(after.axes!.x).toEqual([0, 10]);
    expect(Math.abs(after.b.x - after.a.x)).toBeGreaterThan(Math.abs(s.shape!.b.x - s.shape!.a.x) + 20);
    t.c.run("undo");
    t.c.run("undo");
    expect(t.doc.strokes[0]!.shape!.axes!.x).toEqual([-5, 5]);
    // A drag inside picked axes draws over them instead of moving them.
    t.c.editItem("shape", (x) => ({ ...x, shape: "line" }) as typeof x);
    const mid = pageToScreen(t.c.pageT, { x: s.shape!.a.x + 0.3 * (s.shape!.b.x - s.shape!.a.x), y: s.shape!.a.y + 0.3 * (s.shape!.b.y - s.shape!.a.y) });
    penStroke(t.c, [[mid.x, mid.y], [mid.x + 30, mid.y + 15]]);
    expect(t.doc.strokes).toHaveLength(2);
    expect(t.doc.strokes[0]!.shape!.a).toEqual(s.shape!.a);
    // Tapping inside picks them again; closing the panel lets go.
    penStroke(t.c, [[mid.x - 10, mid.y + 20]]);
    expect(t.c.axesPanel?.id).toBe(s.id);
    t.c.closeAxesPanel();
    expect(t.c.axesPanel).toBeNull();
    expect(t.c.editShape).toBeNull();
  });

  it("lassoed axes: Edit axes… in the menu opens their panel", () => {
    t.c.setStrip(false);
    t.c.editItem("shape", (x) => ({ ...x, shape: "axes" }) as typeof x);
    t.c.run("slot6");
    const r = t.c.sheetRect;
    penStroke(t.c, [[r.x + 200, r.y + 200], [r.x + 400, r.y + 320]]);
    t.c.run("lasso");
    expect(t.c.axesPanel).toBeNull();
    penStroke(t.c, [[r.x + 150, r.y + 150], [r.x + 450, r.y + 150], [r.x + 450, r.y + 380], [r.x + 150, r.y + 380], [r.x + 150, r.y + 150]]);
    const id = t.doc.strokes[0]!.id;
    expect(t.c.selectionAxes).toBe(id);
    expect(t.c.openAxesPanel()).toBe(true);
    expect(t.c.axesPanel?.id).toBe(id);
    expect(t.c.editAxes(id, { grid: "minor" })).toBe(true);
    expect(t.c.axesPanel?.shape.axes?.grid).toBe("minor");
    t.c.closeAxesPanel();
    expect(t.c.axesPanel).toBeNull();
    expect(t.c.liveSelection).toEqual([id]);
  });

  it("embedded in a panel, writes in the panel's frame with no strip or Focus", () => {
    const doc = new PageDoc({ id: "calculator", size: "infinite", sheets: 1, strokes: [] });
    const c = new NotebookController({
      doc,
      readonly: false,
      settings: t.settings,
      pens: createPresetStore(null),
      storage: { load: (k) => (k === STORAGE.strip ? "1" : null), save: () => {} },
      changed: () => {},
      open: () => {},
      prepare,
      viewport: { w: 1440, h: 900 },
      embedded: true,
    });
    c.setFrame({ x: 800, y: 100, w: 500, h: 300 });
    expect(c.strip).toBe(false);
    c.run("toggleMode");
    expect(c.strip).toBe(false);
    expect(c.layout.pageArea).toEqual({ x: 800, y: 100, w: 500, h: 300 });
    expect(c.accept(810, 110)).toBe(true);
    expect(c.accept(700, 110)).toBe(false);
    penStroke(c, [[850, 150], [950, 160]]);
    expect(doc.strokes).toHaveLength(1);
  });

  it("clears the current sheet, undoably", () => {
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.6), stripPoint(t.c, 0.4, 0.6)]);
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.7), stripPoint(t.c, 0.4, 0.7)]);
    expect(t.c.clearSheet()).toBe(2);
    expect(t.doc.strokes).toHaveLength(0);
    t.c.run("undo");
    expect(t.doc.strokes).toHaveLength(2);
  });

  it("selects with the lasso, drags the selection, Esc clears it", () => {
    penStroke(t.c, [stripPoint(t.c, 0.3, 0.6), stripPoint(t.c, 0.35, 0.65)]);
    const before = t.doc.strokes[0]!.raw[0]!.x;
    t.c.run("lasso");
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.2), stripPoint(t.c, 0.5, 0.2), stripPoint(t.c, 0.5, 0.95), stripPoint(t.c, 0.2, 0.95), stripPoint(t.c, 0.2, 0.2)]);
    expect(t.c.liveSelection).toHaveLength(1);
    penStroke(t.c, [stripPoint(t.c, 0.32, 0.62), stripPoint(t.c, 0.42, 0.62)]);
    expect(t.doc.strokes[0]!.raw[0]!.x).toBeGreaterThan(before);
    expect(t.c.run("escape")).toBe(true);
    expect(t.c.liveSelection).toHaveLength(0);
  });

  it("with strokes selected, picking a pen takes it in hand; Restyle redraws with a chosen pen", () => {
    penStroke(t.c, [stripPoint(t.c, 0.3, 0.6), stripPoint(t.c, 0.35, 0.65)]);
    t.c.run("lasso");
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.2), stripPoint(t.c, 0.5, 0.2), stripPoint(t.c, 0.5, 0.95), stripPoint(t.c, 0.2, 0.95), stripPoint(t.c, 0.2, 0.2)]);
    expect(t.c.restyleWith("brush")).toBe(true);
    expect(t.doc.strokes[0]!.pen.ink).toBe("oxblood");
    t.c.run("slot3");
    expect(t.c.tool).toBe("brush");
  });

  it("keeps the input view frozen while the box moves mid-stroke", () => {
    const [x, y] = stripPoint(t.c, 0.2, 0.6);
    t.c.accept(x, y);
    t.c.router.onStart({ ...t.c.toPage(x, y), p: 0.5, t: 0 });
    const frozen = t.c.toPage(x, y);
    t.c.run("moveRight");
    expect(t.c.toPage(x, y)).toEqual(frozen);
    t.c.router.onEnd();
    expect(t.c.toPage(x, y)).not.toEqual(frozen);
  });

  it("finishes a stroke where it started when the strip is put away", () => {
    const [x, y] = stripPoint(t.c, 0.2, 0.6);
    t.c.accept(x, y);
    t.c.router.onStart({ ...t.c.toPage(x, y), p: 0.5, t: 0 });
    t.c.router.onMove([{ ...t.c.toPage(x + 20, y), p: 0.5, t: 8 }], []);
    t.c.run("toggleMode");
    expect(t.c.strip).toBe(false);
    expect(t.doc.strokes).toHaveLength(1);
  });

  it("starts with the strip put away, writing on the page", () => {
    const r = setup({ strip: false });
    expect(r.c.strip).toBe(false);
    expect(r.c.layout.strip).toBeNull();
    const a = r.c.sheetRect;
    penStroke(r.c, [[a.x + 300, a.y + 300], [a.x + 340, a.y + 320]]);
    expect(r.doc.strokes).toHaveLength(1);
  });

  it("moves to the next sheet after the last line, adding a sheet only when the last has ink", () => {
    const last = lastLine("a4", t.c.pitch);
    for (let i = 1; i < last; i++) t.c.run("newLine");
    expect(t.c.line).toBe(last);
    t.c.run("newLine");
    expect(t.c.sheet).toBe(0); // the only sheet is still empty
    penStroke(t.c, [stripPoint(t.c, 0.2, 0.6), stripPoint(t.c, 0.3, 0.7)]);
    t.c.run("newLine");
    expect(t.c.sheet).toBe(1);
    expect(t.doc.sheets).toBe(2);
    expect(lineOf(t.c.box, t.c.pitch, t.c.bounds.ruleTop)).toBe(1);
    expect(t.c.run("prevSheet")).toBe(true);
    expect(t.c.sheet).toBe(0);
  });

  it("enters and leaves Focus, keeping the strip as it was, and Esc leaves it", () => {
    t.c.run("focus");
    expect(t.c.focus).toBe(true);
    expect(t.c.strip).toBe(true);
    expect(t.c.layout.rail).toBeNull();
    expect(t.c.layout.strip).not.toBeNull();
    t.c.run("escape");
    expect(t.c.focus).toBe(false);
  });

  it("pans in strip and whole page modes", () => {
    t.c.panHeld = true;
    const y0 = t.c.box.y;
    penStroke(t.c, [stripPoint(t.c, 0.5, 0.2), stripPoint(t.c, 0.5, 0.9)]);
    expect(t.c.box.y).toBeLessThan(y0 + 1e-9);
    expect(t.doc.strokes).toHaveLength(0);
    t.c.setStrip(false);
    t.c.run("zoomIn");
    const cam = t.c.cam;
    const a = t.c.sheetRect;
    penStroke(t.c, [[a.x + 300, a.y + 300], [a.x + 200, a.y + 200]]);
    expect(t.c.cam.x).toBeGreaterThan(cam.x);
  });

  it("a read-only note can be panned but not written on", () => {
    const r = setup({ readonly: true });
    const [x, y] = stripPoint(r.c, 0.2, 0.6);
    expect(r.c.accept(x, y)).toBe(false);
    r.c.panHeld = true;
    expect(r.c.accept(x, y)).toBe(true);
    expect(r.c.run("undo")).toBe(true);
  });

  it("opens app things through its owner", () => {
    t.c.run("settings");
    expect(t.opened).toEqual(["settings"]);
  });

  it("toggles the notebooks sidebar, which moves the page over", () => {
    const x = t.c.layout.pageArea.x;
    t.c.run("library");
    expect(t.c.sidebar).toBe(true);
    expect(t.c.layout.sidebar).not.toBeNull();
    expect(t.c.layout.pageArea.x).toBeGreaterThan(x);
    t.c.run("library");
    expect(t.c.sidebar).toBe(false);
    expect(t.c.layout.pageArea.x).toBe(x);
  });

  it("remembers the mode and the box per note", () => {
    t.c.run("toggleMode");
    t.c.setStrip(true);
    t.c.run("newLine");
    t.c.run("newLine");
    const line = t.c.line;
    expect(t.store.get(STORAGE.strip)).toBe("1");
    const again = new NotebookController({
      doc: t.doc,
      readonly: false,
      settings: t.settings,
      pens: createPresetStore(null),
      storage: { load: (k) => t.store.get(k) ?? null, save: (k, v) => void t.store.set(k, v) },
      changed: () => {},
      open: () => {},
      prepare,
      viewport: { w: 1440, h: 900 },
    });
    expect(again.line).toBe(line);
  });
});

describe("hand scale reference", () => {
  it("the full page at a 1440×900 window is HAND_REF", () => {
    const { c } = setup({ strip: false });
    expect(Math.abs(c.inputView.scale - HAND_REF)).toBeLessThan(0.01);
  });
});

describe("strokes remember how they were written", () => {
  it("the zoom at pen-down, engine 2 and the tool's feel", () => {
    const t = setup({ strip: false });
    t.settings.update((s) => {
      const first = s.tools.items.find((i) => i.id === s.tools.active)!;
      (first as { feel?: string }).feel = "neat";
    });
    const a = t.c.sheetRect;
    const scale1 = t.c.inputView.scale;
    penStroke(t.c, [[a.x + 100, a.y + 100], [a.x + 160, a.y + 130], [a.x + 220, a.y + 100]]);
    t.c.run("zoomIn");
    const scale2 = t.c.inputView.scale;
    expect(scale2).toBeGreaterThan(scale1);
    const b = t.c.sheetRect;
    penStroke(t.c, [[b.x + 300, b.y + 300], [b.x + 360, b.y + 330], [b.x + 420, b.y + 300]]);
    const [s1, s2] = t.doc.strokes;
    expect(s1!.hand).toBeCloseTo(scale1, 9);
    expect(s2!.hand).toBeCloseTo(scale2, 9);
    expect(s1!.pen.engine).toBe(2);
    expect(s1!.pen.cleanup.loops).toBe(true);
  });
});

describe("selection: scale, turn, tap", () => {
  /** A page point on screen. */
  const S = (c: NotebookController, p: { x: number; y: number }): [number, number] => {
    const s = pageToScreen(c.pageT, p);
    return [s.x, s.y];
  };
  const bbox = (strokes: readonly Stroke[]) => {
    const xs = strokes.flatMap((s) => s.raw.map((q) => q.x)), ys = strokes.flatMap((s) => s.raw.map((q) => q.y));
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  };
  /** Two strokes on the page, lassoed. */
  function selected() {
    const t = setup({ strip: false });
    t.c.run("slot2");
    penStroke(t.c, [S(t.c, { x: 300, y: 400 }), S(t.c, { x: 400, y: 400 })]);
    penStroke(t.c, [S(t.c, { x: 300, y: 450 }), S(t.c, { x: 400, y: 460 })]);
    t.c.run("lasso");
    penStroke(t.c, [S(t.c, { x: 250, y: 350 }), S(t.c, { x: 450, y: 350 }), S(t.c, { x: 450, y: 520 }), S(t.c, { x: 250, y: 520 }), S(t.c, { x: 250, y: 350 })]);
    expect(t.c.liveSelection).toHaveLength(2);
    return t;
  }

  it("a corner scales evenly about the opposite corner, ink width too; one undo puts it back", () => {
    const t = selected();
    const before = t.doc.strokes.map((s) => structuredClone(s));
    const f = t.c.selectionFrame!;
    const [tl, , br] = f.corners;
    const target = { x: tl!.x + (br!.x - tl!.x) * 2, y: tl!.y + (br!.y - tl!.y) * 2 };
    penStroke(t.c, [S(t.c, br!), S(t.c, { x: (br!.x + target.x) / 2, y: (br!.y + target.y) / 2 }), S(t.c, target)]);
    const b0 = bbox(before), b1 = bbox(t.doc.strokes);
    expect((b1.maxX - b1.minX) / (b0.maxX - b0.minX)).toBeCloseTo(2, 1);
    // The frame is the ink's painted bounds (half a line width out), so the ink's own edge moves a hair.
    expect(Math.abs(b1.minX - b0.minX)).toBeLessThan(3);
    expect(t.doc.strokes[0]!.pen.size).toBeCloseTo(before[0]!.pen.size * 2, 1);
    t.c.run("undo");
    expect(t.doc.strokes).toEqual(before);
  });

  it("the handle on its stem turns the selection about its centre", () => {
    const t = selected();
    const b0 = bbox(t.doc.strokes);
    const f = t.c.selectionFrame!;
    const c = f.centre, h = f.rotateHandle;
    const r = Math.hypot(h.x - c.x, h.y - c.y);
    // A quarter turn clockwise: from straight up to straight right.
    penStroke(t.c, [S(t.c, h), S(t.c, { x: c.x + r * 0.7, y: c.y - r * 0.7 }), S(t.c, { x: c.x + r, y: c.y })]);
    const b1 = bbox(t.doc.strokes);
    expect(b1.maxX - b1.minX).toBeCloseTo(b0.maxY - b0.minY, -0.5);
    expect(b1.maxY - b1.minY).toBeCloseTo(b0.maxX - b0.minX, -0.5);
  });

  it("a tap inside opens the menu and moves nothing; a drag inside moves", () => {
    const t = selected();
    const before = structuredClone(t.doc.strokes);
    const f = t.c.selectionFrame!;
    penStroke(t.c, [S(t.c, f.centre), S(t.c, { x: f.centre.x + 0.2, y: f.centre.y })]);
    expect(t.c.selectionMenuAt).not.toBeNull();
    expect(t.doc.strokes).toEqual(before);
    penStroke(t.c, [S(t.c, f.centre), S(t.c, { x: f.centre.x + 40, y: f.centre.y })]);
    expect(t.c.selectionMenuAt).toBeNull();
    expect(bbox(t.doc.strokes).minX).toBeCloseTo(bbox(before).minX + 40, 0);
  });

  it("flips the selection about its centre", () => {
    const t = selected();
    const b0 = bbox(t.doc.strokes);
    const first = t.doc.strokes[1]!.raw.at(-1)!;
    t.c.flipSelection("x");
    const b1 = bbox(t.doc.strokes);
    expect(b1.minX).toBeCloseTo(b0.minX, 6);
    expect(t.doc.strokes[1]!.raw.at(-1)!.x).toBeCloseTo(b0.minX + b0.maxX - first.x, 6);
  });

  it("a lassoed shape gets the selection frame, not its own handles", () => {
    const t = setup({ strip: false });
    t.c.run("slot6");
    penStroke(t.c, [S(t.c, { x: 300, y: 300 }), S(t.c, { x: 350, y: 320 }), S(t.c, { x: 400, y: 340 })]);
    t.c.run("lasso");
    penStroke(t.c, [S(t.c, { x: 250, y: 250 }), S(t.c, { x: 450, y: 250 }), S(t.c, { x: 450, y: 400 }), S(t.c, { x: 250, y: 400 }), S(t.c, { x: 250, y: 250 })]);
    expect(t.c.liveSelection).toHaveLength(1);
    expect(t.c.selectionFrame).not.toBeNull();
    expect(t.c.handles).toEqual([]);
  });
});

describe("copy, cut, paste, duplicate", () => {
  const S = (c: NotebookController, p: { x: number; y: number }): [number, number] => {
    const s = pageToScreen(c.pageT, p);
    return [s.x, s.y];
  };
  function withInk(id = "n1") {
    const t = setup({ strip: false, id });
    t.c.run("slot2");
    penStroke(t.c, [S(t.c, { x: 300, y: 400 }), S(t.c, { x: 400, y: 400 })]);
    penStroke(t.c, [S(t.c, { x: 300, y: 450 }), S(t.c, { x: 400, y: 460 })]);
    t.c.run("lasso");
    penStroke(t.c, [S(t.c, { x: 250, y: 350 }), S(t.c, { x: 450, y: 350 }), S(t.c, { x: 450, y: 520 }), S(t.c, { x: 250, y: 520 }), S(t.c, { x: 250, y: 350 })]);
    return t;
  }
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);

  it("copies into another note, centred in its view, selected, lasso in hand", async () => {
    const a = withInk("n1");
    expect(await a.c.copy()).toBe(true);
    const b = setup({ strip: false, id: "n2" });
    expect(await b.c.paste()).toBe(true);
    expect(b.doc.strokes).toHaveLength(2);
    expect(b.c.liveSelection).toHaveLength(2);
    expect(b.c.tool).toBe("lasso");
    expect(b.doc.strokes.map((s) => s.id)).not.toContain(a.doc.strokes[0]!.id);
  });

  it("pasting in the same note nudges the copies", async () => {
    const a = withInk();
    await a.c.copy();
    await a.c.paste();
    expect(a.doc.strokes).toHaveLength(4);
    expect(a.doc.strokes[2]!.raw[0]!.x).toBeCloseTo(a.doc.strokes[0]!.raw[0]!.x + 24, 6);
  });

  it("cut takes the selection away in one step", async () => {
    const a = withInk();
    expect(await a.c.cut()).toBe(true);
    expect(a.doc.strokes).toHaveLength(0);
    a.c.run("undo");
    expect(a.doc.strokes).toHaveLength(2);
  });

  it("duplicate adds nudged copies and selects them", () => {
    const a = withInk();
    const ids = a.doc.strokes.map((s) => s.id);
    expect(a.c.duplicate()).toBe(true);
    expect(a.doc.strokes).toHaveLength(4);
    expect(a.c.liveSelection.some((id) => ids.includes(id))).toBe(false);
  });

  it("pastes a picture: its file is saved before it appears, and it is selected", async () => {
    const a = setup({ strip: false });
    await a.c.pasteImage(png, "image/png", 800, 400);
    expect(a.doc.strokes).toHaveLength(1);
    const g = a.doc.strokes[0]!.image!;
    expect(a.files.get(g.asset)).toEqual(png);
    expect(g.b.x - g.a.x).toBeLessThanOrEqual(PAGE_WIDTH * 0.6 + 1e-9);
    expect(a.c.liveSelection).toEqual([a.doc.strokes[0]!.id]);
  });

  it("a picture copied into another note brings its file along", async () => {
    const a = setup({ strip: false, id: "n1" });
    await a.c.pasteImage(png, "image/png", 100, 50);
    await a.c.copy();
    const b = setup({ strip: false, id: "n2" });
    await b.c.paste();
    const g = b.doc.strokes[0]!.image!;
    expect(b.files.get(g.asset)).toEqual(png);
  });
});

describe("fixes from review", () => {
  const S = (c: NotebookController, p: { x: number; y: number }): [number, number] => {
    const s = pageToScreen(c.pageT, p);
    return [s.x, s.y];
  };

  it("a tiny selection moves when dragged from inside, and a tap on it opens the menu", () => {
    const t = setup({ strip: false });
    t.c.run("slot2");
    penStroke(t.c, [S(t.c, { x: 400, y: 400 }), S(t.c, { x: 403, y: 401 })]);
    t.c.run("lasso");
    penStroke(t.c, [S(t.c, { x: 380, y: 380 }), S(t.c, { x: 420, y: 380 }), S(t.c, { x: 420, y: 420 }), S(t.c, { x: 380, y: 420 }), S(t.c, { x: 380, y: 380 })]);
    expect(t.c.liveSelection).toHaveLength(1);
    const f = t.c.selectionFrame!;
    penStroke(t.c, [S(t.c, f.centre), S(t.c, { x: f.centre.x + 0.1, y: f.centre.y })]);
    expect(t.c.selectionMenuAt).not.toBeNull();
    const x0 = t.doc.strokes[0]!.raw[0]!.x;
    penStroke(t.c, [S(t.c, f.centre), S(t.c, { x: f.centre.x + 30, y: f.centre.y + 30 })]);
    expect(t.doc.strokes[0]!.raw[0]!.x).toBeCloseTo(x0 + 30, 3);
    expect(t.doc.strokes[0]!.pen.size).toBeCloseTo(t.c.penFor("fineliner").size, 6);
  });

  it("the turn handle is where the view shows it: its stem is a fixed length on screen in each view", () => {
    const t = setup({ strip: false });
    t.c.run("slot2");
    penStroke(t.c, [S(t.c, { x: 300, y: 400 }), S(t.c, { x: 400, y: 400 })]);
    t.c.run("lasso");
    penStroke(t.c, [S(t.c, { x: 250, y: 350 }), S(t.c, { x: 450, y: 350 }), S(t.c, { x: 450, y: 450 }), S(t.c, { x: 250, y: 450 }), S(t.c, { x: 250, y: 350 })]);
    const f = t.c.selectionFrame!;
    for (const scale of [0.5, 1, 4]) {
      const h = rotateHandleAt(f, scale);
      const top = { x: (f.corners[0]!.x + f.corners[1]!.x) / 2, y: (f.corners[0]!.y + f.corners[1]!.y) / 2 };
      expect(Math.hypot(h.x - top.x, h.y - top.y) * scale).toBeCloseTo(28, 6);
    }
  });

  it("ink scaled far down or up keeps its look after saving and reopening", () => {
    const t = setup({ strip: false });
    t.c.run("slot2");
    penStroke(t.c, [S(t.c, { x: 300, y: 400 }), S(t.c, { x: 400, y: 400 })]);
    t.c.run("lasso");
    penStroke(t.c, [S(t.c, { x: 250, y: 350 }), S(t.c, { x: 450, y: 350 }), S(t.c, { x: 450, y: 450 }), S(t.c, { x: 250, y: 450 }), S(t.c, { x: 250, y: 350 })]);
    for (const scale of [0.05, 20]) {
      t.c.transformSelection({ pivot: { x: 350, y: 400 }, scale, rot: 0, flipX: false, flipY: false, dx: 0, dy: 0 });
      const r = readPage(serializePage(t.doc.toPage()), "n1");
      expect(r.kind).toBe("ok");
      const back = r.kind === "ok" ? r.page.strokes[0]! : null;
      expect(back!.pen.size).toBeCloseTo(t.doc.strokes[0]!.pen.size, 6);
      expect(back!.hand).toBeCloseTo(t.doc.strokes[0]!.hand!, 2);
    }
  });
});
