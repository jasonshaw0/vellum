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
