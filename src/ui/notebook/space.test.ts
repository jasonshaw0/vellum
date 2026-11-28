// The space gesture through the controller: armed from the More menu, one drag, then the tool
// in hand again. The mapping itself is tested in doc/space.test.ts.
import { describe, expect, it } from "vitest";
import { HEADER_BAND } from "../../engine/constants";
import { PageDoc } from "../../doc/pageDoc";
import { lastLine, SHEET_HEIGHT, type SheetSpec } from "../../doc/sheets";
import type { Stroke } from "../../doc/types";
import { buildStroke } from "../../engine/pipeline";
import type { RawSample, Vec } from "../../engine/types";
import { createPresetStore } from "../../pens/store";
import { BUILTINS } from "../../pens/builtins";
import type { PenPreset } from "../../pens/types";
import type { PreparedStroke } from "../../render/prepared";
import { parseSettings } from "../../settings/parse";
import type { Settings } from "../../settings/types";
import { pageToScreen } from "../../view/mapper";
import { NotebookController, STORAGE } from "./controller.svelte";

const prepare = (s: { raw: RawSample[]; pen: PenPreset; seed: number; id?: string }, final: boolean): PreparedStroke => ({
  id: s.id ?? "",
  geom: buildStroke(s.raw, s.pen, { final }),
  pen: s.pen,
  seed: s.seed,
});

const P = 40; // the default pitch
const R0 = HEADER_BAND;

const ink = (id: string, y0: number, y1 = y0 + 20): Stroke => ({
  id,
  raw: [
    { x: 300, y: y0, p: 0.5, t: 0 },
    { x: 340, y: y1, p: 0.5, t: 8 },
  ],
  pen: structuredClone(BUILTINS[0]!),
  seed: 1,
});
const top = (s: Stroke | undefined) => Math.min(...s!.raw.map((q) => q.y));

function setup(opts: { strokes?: Stroke[]; readonly?: boolean; sheetSpecs?: SheetSpec[] } = {}) {
  const store = new Map<string, string>([[STORAGE.strip, "0"]]);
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
  const doc = new PageDoc({ id: "n1", size: "a4", sheets: 1, strokes: opts.strokes ?? [], ...(opts.sheetSpecs ? { sheetSpecs: opts.sheetSpecs } : {}) });
  let saves = 0;
  const c = new NotebookController({
    doc,
    readonly: opts.readonly ?? false,
    settings,
    pens: createPresetStore(null),
    storage: { load: (k) => store.get(k) ?? null, save: (k, v) => void store.set(k, v) },
    changed: () => saves++,
    open: () => {},
    prepare,
    viewport: { w: 1440, h: 900 },
  });
  return { c, doc, saves: () => saves };
}

/** A pen gesture on the page, in page units: press, the moves, lift (or not). */
function drag(c: NotebookController, pts: Vec[], lift = true) {
  const scr = pts.map((p) => pageToScreen(c.pageT, p));
  const s = (p: Vec, t: number): RawSample => ({ ...c.toPage(p.x, p.y), p: 0.5, t });
  if (!c.accept(scr[0]!.x, scr[0]!.y)) throw new Error("not on the sheet");
  c.router.onStart(s(scr[0]!, 0));
  for (const [i, p] of scr.slice(1).entries()) c.router.onMove([s(p, (i + 1) * 8)], []);
  if (lift) c.router.onEnd();
}

describe("space mode", () => {
  it("the next drag inserts whole lines below the guide, as one undo step, then the pen is back", () => {
    const a = ink("a", R0 + P + 5);
    const b = ink("b", R0 + 6 * P + 5);
    const t = setup({ strokes: [a, b] });
    const tool = t.c.activeId;
    expect(t.c.startSpace()).toBe(true);
    expect(t.c.spaceArmed).toBe(true);
    // Press near rule 4, drag down two lines and a bit.
    drag(t.c, [{ x: 500, y: R0 + 4 * P + 8 }, { x: 500, y: R0 + 5 * P }, { x: 500, y: R0 + 6 * P + 18 }]);
    expect(top(t.doc.strokes[0])).toBe(R0 + P + 5);
    expect(top(t.doc.strokes[1])).toBe(R0 + 8 * P + 5);
    expect(t.saves()).toBe(1);
    expect(t.c.spaceArmed).toBe(false);
    expect(t.c.activeId).toBe(tool);
    // The next drag writes again.
    drag(t.c, [{ x: 500, y: R0 + 12 * P }, { x: 560, y: R0 + 12 * P + 10 }]);
    expect(t.doc.strokes).toHaveLength(3);
    t.c.run("undo");
    t.c.run("undo");
    expect(t.doc.strokes).toEqual([a, b]);
  });

  it("shows the guide and the content shifting while dragging; nothing changes until the lift", () => {
    const b = ink("b", R0 + 6 * P + 5);
    const t = setup({ strokes: [b] });
    t.c.startSpace();
    drag(t.c, [{ x: 500, y: R0 + 3 * P - 6 }, { x: 500, y: R0 + 6 * P }], false);
    expect(t.c.space).toMatchObject({ guide: R0 + 3 * P, lines: 3, target: R0 + 6 * P });
    expect(t.c.space!.moves).toEqual([{ id: "b", dy: 3 * P }]);
    expect(t.c.fade).toEqual(new Set(["b"]));
    expect(t.c.spaceGuide).toBe(R0 + 3 * P);
    expect(t.c.shapeHint?.text).toBe("Insert 3 lines");
    expect(top(t.doc.strokes[0])).toBe(R0 + 6 * P + 5);
    t.c.router.onEnd();
    expect(top(t.doc.strokes[0])).toBe(R0 + 9 * P + 5);
    expect(t.c.space).toBeNull();
    expect(t.c.shapeHint).toBeNull();
  });

  it("dragging up removes space, stopping at the content above", () => {
    const a = ink("a", R0 + 2 * P + 8, R0 + 3 * P + 6);
    const b = ink("b", R0 + 8 * P + 4);
    const t = setup({ strokes: [a, b] });
    t.c.startSpace();
    drag(t.c, [{ x: 500, y: R0 + 6 * P }, { x: 500, y: R0 + 3 * P }, { x: 500, y: R0 }], false);
    // b may come up to row 3, just under a: 5 lines, though the drag asked for 6.
    expect(t.c.space).toMatchObject({ lines: -5, stopped: true });
    expect(t.c.shapeHint?.snapped).toBe("up to the ink above");
    t.c.router.onEnd();
    expect(top(t.doc.strokes[1])).toBe(R0 + 3 * P + 4);
    expect(top(t.doc.strokes[0])).toBe(R0 + 2 * P + 8);
  });

  it("pushes content past the sheet's last line onto a new sheet", () => {
    const L = lastLine("a4", P);
    const last = ink("last", R0 + (L - 1) * P + 6);
    const t = setup({ strokes: [last] });
    expect(t.doc.sheets).toBe(1);
    t.c.startSpace();
    drag(t.c, [{ x: 500, y: R0 + 2 * P }, { x: 500, y: R0 + 4 * P }]);
    // Two lines down from the last row: the second row of sheet 2.
    expect(top(t.doc.strokes[0])).toBe(SHEET_HEIGHT.a4 + R0 + P + 6);
    expect(t.doc.sheets).toBe(2);
    t.c.run("undo");
    expect(t.doc.strokes).toEqual([last]);
    expect(t.doc.sheets).toBe(1);
  });

  it("Esc leaves space mode, or drops a drag under way", () => {
    const b = ink("b", R0 + 6 * P);
    const t = setup({ strokes: [b] });
    t.c.startSpace();
    expect(t.c.run("escape")).toBe(true);
    expect(t.c.spaceArmed).toBe(false);
    t.c.startSpace();
    drag(t.c, [{ x: 500, y: R0 + 2 * P }, { x: 500, y: R0 + 5 * P }], false);
    expect(t.c.space?.lines).toBe(3);
    expect(t.c.run("escape")).toBe(true);
    expect(t.c.space).toBeNull();
    expect(t.c.inGesture).toBe(false);
    t.c.router.onEnd();
    expect(t.doc.strokes).toEqual([b]);
    expect(t.c.canUndo).toBe(false);
  });

  it("a drag that ends where it started changes nothing", () => {
    const t = setup({ strokes: [ink("b", R0 + 6 * P)] });
    t.c.startSpace();
    drag(t.c, [{ x: 500, y: R0 + 2 * P }, { x: 500, y: R0 + 2 * P + 12 }]);
    expect(t.c.canUndo).toBe(false);
    expect(t.saves()).toBe(0);
  });

  it("picking a tool leaves space mode; a read-only note can't enter it", () => {
    const t = setup();
    t.c.startSpace();
    t.c.setTool(t.c.settings.tools.items[1]!.id);
    expect(t.c.spaceArmed).toBe(false);
    expect(setup({ readonly: true }).c.startSpace()).toBe(false);
  });

  it("on a PDF note, content moves in plain y and the PDF pages stay", () => {
    const specs: SheetSpec[] = [{ h: 830, pdf: { asset: "a.pdf", page: 0, rect: { x: 0, y: 0, w: 1120, h: 830 } } }];
    const b = ink("b", 405);
    const t = setup({ strokes: [b], sheetSpecs: specs });
    t.c.startSpace();
    // Rules on a PDF sheet count from its top: the guide is at 360.
    drag(t.c, [{ x: 500, y: 365 }, { x: 500, y: 445 }]);
    expect(top(t.doc.strokes[0])).toBe(485);
    expect(t.doc.layout.specs).toEqual(specs);
    expect(t.doc.toPage().sheetSpecs).toEqual(specs);
  });
});
