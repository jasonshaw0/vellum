import { describe, expect, it } from "vitest";
import { mmToUnits } from "../engine/constants";
import { createPresetStore } from "../pens/store";
import { DEFAULT_SETTINGS } from "../settings/defaults";
import type { PenItem } from "../settings/types";
import {
  addItem,
  assignPreset,
  copyName,
  dropMissingPresets,
  duplicateItem,
  effectivePen,
  itemById,
  itemLabel,
  moveItem,
  nthItem,
  pushCustomInk,
  removeItem,
  setItemFeel,
  setItemInk,
  setItemWidth,
  stepItemWidth,
} from "./slots";

const tools = DEFAULT_SETTINGS.tools;
const pen = (t: typeof tools, id: string) => itemById(t, id) as PenItem;

describe("the tool case", () => {
  it("numbers the tools 1-n in case order", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => nthItem(tools, n)?.kind)).toEqual(["fountain", "fineliner", "brush", "pencil", "highlighter", "shape", "eraser", "lasso"]);
    expect(nthItem(tools, 9)).toBeNull();
  });

  it("writes with the tool's preset in its ink and width", () => {
    const store = createPresetStore(null);
    const t = setItemWidth(setItemInk(tools, "fountain", "oxblood"), "fountain", 1.2);
    const p = effectivePen(pen(t, "fountain"), store);
    expect(p.id).toBe("builtin:fountain");
    expect(p.ink).toBe("oxblood");
    expect(p.size).toBeCloseTo(mmToUnits(1.2));
    expect(p.renderer).toBe("nib");
  });

  it("keeps widths in each tool's range and steps by its step", () => {
    expect(pen(setItemWidth(tools, "fountain", 99), "fountain").mm).toBe(3);
    expect(pen(setItemWidth(tools, "highlighter", 0), "highlighter").mm).toBe(2);
    expect(pen(stepItemWidth(tools, "fountain", 1), "fountain").mm).toBe(0.8);
    expect((itemById(stepItemWidth(tools, "eraser", -1), "eraser") as { mm: number }).mm).toBe(2);
  });

  it("falls back to the built-in when a pen's preset is gone", () => {
    const store = createPresetStore(null);
    const t = assignPreset(tools, "brush", "user:gone");
    expect(effectivePen(pen(t, "brush"), store).id).toBe("builtin:brush");
    expect(pen(dropMissingPresets(t, store), "brush").preset).toBe("builtin:brush");
  });

  it("adds, duplicates (just below), reorders and removes tools", () => {
    let t = duplicateItem(tools, "fountain", "f2");
    expect(t.items.map((x) => x.id).slice(0, 3)).toEqual(["fountain", "f2", "fineliner"]);
    expect(t.active).toBe("f2");
    expect(itemLabel(t, itemById(t, "f2")!)).toBe("Fountain 2");
    expect(itemLabel(t, itemById(t, "fountain")!)).toBe("Fountain");
    t = addItem(t, "eraser", "e2");
    expect(t.items.at(-1)).toMatchObject({ id: "e2", kind: "eraser", mode: "pixel" });
    t = moveItem(t, "e2", 0);
    expect(t.items[0]!.id).toBe("e2");
    t = removeItem(t, "e2");
    expect(t.items.some((x) => x.id === "e2")).toBe(false);
    expect(t.active).toBe(t.items[0]!.id);
  });

  it("never removes the last tool", () => {
    let t = tools;
    for (const it of tools.items) t = removeItem(t, it.id);
    expect(t.items).toHaveLength(1);
  });

  it("keeps custom inks newest first, without repeats, at most eight", () => {
    let t = tools;
    for (let i = 0; i < 10; i++) t = pushCustomInk(t, `#00000${i}`);
    t = pushCustomInk(t, "#000003");
    expect(t.customInks[0]).toBe("#000003");
    expect(t.customInks).toHaveLength(8);
    expect(new Set(t.customInks).size).toBe(8);
  });

  it("names copies with the next free number", () => {
    expect(copyName("Fountain", ["Fountain 2"])).toBe("Fountain 3");
  });
});

describe("feel on a tool", () => {
  const store = createPresetStore(null);
  const first = tools.items.find((t) => t.kind === "fountain") as PenItem;
  it("is applied by effectivePen, which stamps engine 2", () => {
    expect(effectivePen(first, store).engine).toBe(2);
    const neat = effectivePen({ ...first, feel: "neat" }, store);
    expect(neat.engine).toBe(2);
    expect(neat.cleanup.loops).toBe(true);
    expect(neat.ink).toBe(first.ink);
  });
  it("is set and cleared", () => {
    const t = setItemFeel(tools, first.id, "steady");
    expect((itemById(t, first.id) as PenItem).feel).toBe("steady");
    const back = setItemFeel(t, first.id, undefined);
    expect("feel" in (itemById(back, first.id) as PenItem)).toBe(false);
  });
});
