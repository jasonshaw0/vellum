import { describe, expect, it } from "vitest";
import { resolveKey, type KeyInput } from "../view/keys";
import { CAPTURE_START, DEFAULT_BINDINGS, bindingFromKey, captureStep, findConflict, formatBinding, heldFromPointer, parseBinding } from "./binding";

const k = (key: string, m: Partial<KeyInput> = {}): KeyInput => ({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...m });

describe("key bindings", () => {
  it("resolves every default", () => {
    expect(resolveKey(DEFAULT_BINDINGS, k("z", { ctrlKey: true }))).toBe("undo");
    expect(resolveKey(DEFAULT_BINDINGS, k("Z", { ctrlKey: true, shiftKey: true }))).toBe("redo");
    expect(resolveKey(DEFAULT_BINDINGS, k("y", { ctrlKey: true }))).toBe("redo");
    expect(resolveKey(DEFAULT_BINDINGS, k("x"))).toBe("eraser");
    expect(resolveKey(DEFAULT_BINDINGS, k("+", { shiftKey: true }))).toBe("zoomIn");
    expect(resolveKey(DEFAULT_BINDINGS, k(",", { ctrlKey: true }))).toBe("settings");
    expect(resolveKey(DEFAULT_BINDINGS, k("o"))).toBe("library");
    expect(resolveKey(DEFAULT_BINDINGS, k("r"))).toBe("applyPen");
    expect(resolveKey(DEFAULT_BINDINGS, k("3"))).toBe("slot3");
    expect(resolveKey(DEFAULT_BINDINGS, k("Alt", { altKey: true }))).toBe("pan");
    expect(resolveKey(DEFAULT_BINDINGS, k("ArrowLeft"))).toBe("moveLeft");
  });
  it("letters need the exact Shift state", () => expect(resolveKey(DEFAULT_BINDINGS, k("W", { shiftKey: true }))).toBeNull());
  it("Escape is fixed and wins even when bound elsewhere", () => {
    const map = { ...DEFAULT_BINDINGS, undo: [bindingFromKey(k("Escape"))] };
    expect(resolveKey(map, k("Escape"))).toBe("escape");
  });
  it("ignores keys typed into text fields but not sliders", () => {
    expect(resolveKey(DEFAULT_BINDINGS, k("m", { targetTag: "INPUT" }))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("p", { targetTag: "INPUT", targetType: "range" }))).toBe("penLab");
  });
  it("an unbound key does nothing", () => expect(resolveKey(DEFAULT_BINDINGS, k("j"))).toBeNull());
  it("captures Ctrl+Z without stopping at Ctrl", () => {
    let s = captureStep(CAPTURE_START, { ...k("Control", { ctrlKey: true }), type: "down" });
    expect(s.status).toBe("waiting");
    s = captureStep(s, { ...k("z", { ctrlKey: true }), type: "down" });
    expect(s).toEqual({ status: "done", binding: { key: "z", ctrl: true, alt: false, shift: false, meta: false } });
  });
  it("captures a lone modifier on its release", () => {
    let s = captureStep(CAPTURE_START, { ...k("Alt", { altKey: true }), type: "down" });
    s = captureStep(s, { ...k("Alt"), type: "up" });
    expect(s).toEqual({ status: "done", binding: { key: "Alt", ctrl: false, alt: false, shift: false, meta: false } });
  });
  it("Escape cancels a capture instead of binding", () =>
    expect(captureStep(CAPTURE_START, { ...k("Escape"), type: "down" })).toEqual({ status: "cancelled" }));
  it("finds the action already using a key", () => {
    expect(findConflict(DEFAULT_BINDINGS, bindingFromKey(k("x")))).toBe("eraser");
    expect(findConflict(DEFAULT_BINDINGS, bindingFromKey(k("x")), "eraser")).toBeNull();
  });
  it("formats bindings for people", () => {
    expect(formatBinding({ key: "z", ctrl: true, alt: false, shift: true, meta: false })).toBe("Ctrl+Shift+Z");
    expect(formatBinding(bindingFromKey(k(" ")))).toBe("Space");
    expect(formatBinding(bindingFromKey(k("ArrowLeft")))).toBe("←");
    expect(formatBinding(DEFAULT_BINDINGS.pan[0]!)).toBe("Alt");
    expect(formatBinding(DEFAULT_BINDINGS.settings[0]!)).toBe("Ctrl+,");
  });
  it("treats Shift as part of a shifted character everywhere", () => {
    const plus = bindingFromKey(k("+", { shiftKey: true }));
    expect(plus).toEqual(DEFAULT_BINDINGS.zoomIn[1]);
    expect(findConflict(DEFAULT_BINDINGS, plus)).toBe("zoomIn");
    expect(formatBinding(plus)).toBe("+");
    let st = captureStep(CAPTURE_START, { ...k("Shift", { shiftKey: true }), type: "down" });
    st = captureStep(st, { ...k("+", { shiftKey: true }), type: "down" });
    expect(st).toEqual({ status: "done", binding: DEFAULT_BINDINGS.zoomIn[1] });
    expect(parseBinding({ key: "+", ctrl: false, alt: false, shift: true, meta: false })).toEqual(DEFAULT_BINDINGS.zoomIn[1]);
  });
  it("parses only well-formed bindings", () => {
    expect(parseBinding({ key: "q", ctrl: false, alt: false, shift: false, meta: false })).not.toBeNull();
    expect(parseBinding({ key: "", ctrl: false })).toBeNull();
    expect(parseBinding("q")).toBeNull();
  });
  it("reads a held modifier from pointer events", () => {
    expect(heldFromPointer(DEFAULT_BINDINGS.pan[0]!, { altKey: true, ctrlKey: false, shiftKey: false, metaKey: false })).toBe(true);
    expect(heldFromPointer(bindingFromKey(k("h")), { altKey: true, ctrlKey: false, shiftKey: false, metaKey: false })).toBeNull();
  });
});
