import { describe, expect, it } from "vitest";
import { mmToUnits } from "../engine/constants";
import { createPresetStore } from "../pens/store";
import { DEFAULT_SETTINGS } from "../settings/defaults";
import {
  assignPreset,
  copyName,
  dropMissingPresets,
  effectivePen,
  pushCustomInk,
  setSlotInk,
  setSlotWidth,
  slotKind,
  stepSlotWidth,
} from "./slots";

const tools = DEFAULT_SETTINGS.tools;

describe("tool slots", () => {
  it("numbers the seven tools 1–7", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(slotKind)).toEqual(["fountain", "fineliner", "brush", "pencil", "highlighter", "eraser", "lasso"]);
    expect(slotKind(8)).toBeNull();
  });

  it("writes with the slot's preset in the slot's ink and width", () => {
    const store = createPresetStore(null);
    const t = setSlotWidth(setSlotInk(tools, "fountain", "oxblood"), "fountain", 1.2);
    const pen = effectivePen("fountain", t, store);
    expect(pen.id).toBe("builtin:fountain");
    expect(pen.ink).toBe("oxblood");
    expect(pen.size).toBeCloseTo(mmToUnits(1.2));
    expect(pen.renderer).toBe("nib");
  });

  it("keeps widths in each tool's range and steps by its step", () => {
    expect(setSlotWidth(tools, "fountain", 99).slots.fountain.mm).toBe(3);
    expect(setSlotWidth(tools, "highlighter", 0).slots.highlighter.mm).toBe(2);
    expect(stepSlotWidth(tools, "fountain", 1).slots.fountain.mm).toBe(0.8);
    expect(stepSlotWidth(tools, "eraser", -1).eraserMm).toBe(2);
  });

  it("falls back to the built-in when a slot's preset is gone", () => {
    const store = createPresetStore(null);
    const t = assignPreset(tools, "brush", "user:gone");
    expect(effectivePen("brush", t, store).id).toBe("builtin:brush");
    expect(dropMissingPresets(t, store).slots.brush.preset).toBe("builtin:brush");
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
