import { describe, expect, it } from "vitest";
import { actionFor, mustPrevent, type KeyInput } from "./keys";

const k = (key: string, mods: Partial<KeyInput> = {}): KeyInput => ({ key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });

describe("actionFor", () => {
  const cases: [KeyInput, unknown][] = [
    [k("z", { ctrlKey: true }), { kind: "undo" }],
    [k("y", { ctrlKey: true }), { kind: "redo" }],
    [k("Z", { ctrlKey: true, shiftKey: true }), { kind: "redo" }],
    [k(" "), { kind: "advance" }],
    [k("Enter"), { kind: "newLine" }],
    [k("m"), { kind: "toggleMode" }],
    [k("M"), { kind: "toggleMode" }],
    [k("x"), { kind: "toggleEraser" }],
    [k("q"), { kind: "zoom", delta: 0.25 }],
    [k("e"), { kind: "zoom", delta: -0.25 }],
    [k("w"), { kind: "move", dx: 0, dy: -1 }],
    [k("a"), { kind: "move", dx: -0.3, dy: 0 }],
    [k("s"), { kind: "move", dx: 0, dy: 1 }],
    [k("d"), { kind: "move", dx: 0.3, dy: 0 }],
    [k("W", { shiftKey: true }), { kind: "move", dx: 0, dy: -1 }],
    [k("l"), { kind: "toggleLasso" }],
    [k("1"), { kind: "pen", index: 0 }],
    [k("3"), { kind: "pen", index: 2 }],
    [k("9"), { kind: "pen", index: 8 }],
    [k("p"), { kind: "penLab" }],
    [k("+"), { kind: "zoom", delta: 0.25 }],
    [k("="), { kind: "zoom", delta: 0.25 }],
    [k("-"), { kind: "zoom", delta: -0.25 }],
    [k("ArrowLeft"), { kind: "move", dx: -0.3, dy: 0 }],
    [k("ArrowRight"), { kind: "move", dx: 0.3, dy: 0 }],
    [k("ArrowUp"), { kind: "move", dx: 0, dy: -1 }],
    [k("ArrowDown"), { kind: "move", dx: 0, dy: 1 }],
    [k("Delete"), { kind: "deleteSelection" }],
    [k("Backspace"), { kind: "deleteSelection" }],
    [k("Escape"), { kind: "escape" }],
  ];
  for (const [input, action] of cases) {
    it(`${input.ctrlKey ? "Ctrl+" : ""}${input.shiftKey ? "Shift+" : ""}${JSON.stringify(input.key)}`, () => {
      expect(actionFor(input)).toEqual(action);
    });
  }

  it("ignores keys typed into text fields", () => {
    expect(actionFor(k("m", { targetTag: "INPUT" }))).toBeNull();
    expect(actionFor(k("1", { targetTag: "INPUT" }))).toBeNull();
    expect(actionFor(k("e", { targetTag: "TEXTAREA" }))).toBeNull();
    expect(actionFor(k("Delete", { targetTag: "SELECT" }))).toBeNull();
  });

  it("needs Ctrl for undo and ignores Alt/Meta combinations", () => {
    expect(actionFor(k("z"))).toBeNull();
    expect(actionFor(k("m", { altKey: true }))).toBeNull();
    expect(actionFor(k("m", { metaKey: true }))).toBeNull();
    expect(actionFor(k("Alt", { altKey: true }))).toBeNull();
    expect(actionFor(k("w", { altKey: true }))).toBeNull();
    expect(actionFor(k("0"))).toBeNull();
  });
});

describe("keys in the Pen Lab and on toolbar buttons", () => {
  it("still closes the Pen Lab with Esc or P after a slider or checkbox was used", () => {
    expect(actionFor(k("Escape", { targetTag: "INPUT", targetType: "range" }))).toEqual({ kind: "escape" });
    expect(actionFor(k("p", { targetTag: "INPUT", targetType: "checkbox" }))).toEqual({ kind: "penLab" });
    expect(actionFor(k("p", { targetTag: "INPUT", targetType: "text" }))).toBeNull();
    expect(actionFor(k("p", { targetTag: "INPUT" }))).toBeNull();
  });

  it("always swallows Enter and Space so they never click a focused toolbar button", () => {
    expect(mustPrevent({ kind: "newLine" })).toBe(true);
    expect(mustPrevent({ kind: "advance" })).toBe(true);
  });
});
