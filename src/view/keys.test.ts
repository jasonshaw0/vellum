import { describe, expect, it } from "vitest";
import { DEFAULT_BINDINGS } from "../keys/binding";
import { mustPrevent, resolveKey, type KeyInput } from "./keys";

const k = (key: string, mods: Partial<KeyInput> = {}): KeyInput => ({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });

describe("typing in fields", () => {
  it("ignores keys typed into text fields", () => {
    expect(resolveKey(DEFAULT_BINDINGS, k("m", { targetTag: "INPUT" }))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("1", { targetTag: "INPUT" }))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("e", { targetTag: "TEXTAREA" }))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("Delete", { targetTag: "SELECT" }))).toBeNull();
  });

  it("still closes the Pen Lab with Esc or P after a slider or checkbox was used", () => {
    expect(resolveKey(DEFAULT_BINDINGS, k("Escape", { targetTag: "INPUT", targetType: "range" }))).toBe("escape");
    expect(resolveKey(DEFAULT_BINDINGS, k("p", { targetTag: "INPUT", targetType: "checkbox" }))).toBe("penLab");
    expect(resolveKey(DEFAULT_BINDINGS, k("p", { targetTag: "INPUT", targetType: "text" }))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("p", { targetTag: "INPUT" }))).toBeNull();
  });

  it("always swallows Enter and Space so they never click a focused toolbar button", () => {
    expect(mustPrevent("newLine")).toBe(true);
    expect(mustPrevent("advance")).toBe(true);
    expect(mustPrevent("undo")).toBe(false);
  });
});

describe("popover controls", () => {
  it("leaves arrows and zoom keys to a slider or colour picker in an open popover", () => {
    const pop = { targetTag: "INPUT", targetType: "range", inPopover: true };
    expect(resolveKey(DEFAULT_BINDINGS, k("ArrowLeft", pop))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("ArrowRight", pop))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("ArrowUp", pop))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("ArrowDown", pop))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("q", pop))).toBeNull();
    expect(resolveKey(DEFAULT_BINDINGS, k("e", { ...pop, targetType: "color" }))).toBeNull();
  });

  it("still runs other bindings from a popover control", () => {
    const pop = { targetTag: "INPUT", targetType: "range", inPopover: true };
    expect(resolveKey(DEFAULT_BINDINGS, k("Escape", pop))).toBe("escape");
    expect(resolveKey(DEFAULT_BINDINGS, k("z", { ...pop, ctrlKey: true }))).toBe("undo");
    expect(resolveKey(DEFAULT_BINDINGS, k("t", pop))).toBe("showTools");
  });

  it("moves the box with the arrows outside popovers", () => {
    expect(resolveKey(DEFAULT_BINDINGS, k("ArrowLeft", { targetTag: "INPUT", targetType: "range" }))).toBe("moveLeft");
    expect(resolveKey(DEFAULT_BINDINGS, k("ArrowLeft"))).toBe("moveLeft");
  });
});
