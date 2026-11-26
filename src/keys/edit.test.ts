import { describe, expect, it } from "vitest";
import { DEFAULT_BINDINGS, type Binding, type KeyBindings } from "./binding";
import { addBinding, rebind, removeBinding, resetAction } from "./edit";

const b = (key: string): Binding => ({ key, ctrl: false, alt: false, shift: false, meta: false });
const fresh = (): KeyBindings => JSON.parse(JSON.stringify(DEFAULT_BINDINGS));

describe("addBinding", () => {
  it("adds to an action with room", () => {
    const k = fresh();
    addBinding(k, "undo", b("u"));
    expect(k.undo).toHaveLength(2);
    expect(k.undo[1]).toEqual(b("u"));
  });
  it("is a no-op for a binding already on the same action", () => {
    const k = fresh();
    addBinding(k, "eraser", b("x"));
    expect(k.eraser).toEqual([b("x")]);
  });
  it("moves a binding from another action", () => {
    const k = fresh();
    addBinding(k, "lasso", b("x"));
    expect(k.eraser).toEqual([]);
    expect(k.lasso).toEqual([b("l"), b("x")]);
  });
  it("does not exceed the maximum", () => {
    const k = fresh();
    addBinding(k, "zoomIn", b("u"));
    expect(k.zoomIn).toHaveLength(2);
    expect(k.zoomIn.some((x) => x.key === "u")).toBe(false);
  });
  it("does not remove from the other action when it would not fit", () => {
    const k = fresh();
    addBinding(k, "zoomIn", b("x"));
    expect(k.eraser).toEqual([b("x")]);
  });
});

describe("removeBinding", () => {
  it("removes one chip by index", () => {
    const k = fresh();
    removeBinding(k, "redo", 0);
    expect(k.redo).toHaveLength(1);
    expect(k.redo[0]?.key).toBe("z");
  });
});

describe("resetAction", () => {
  it("restores defaults without aliasing", () => {
    const k = fresh();
    k.undo = [];
    resetAction(k, "undo");
    expect(k.undo).toEqual(DEFAULT_BINDINGS.undo);
    expect(k.undo).not.toBe(DEFAULT_BINDINGS.undo);
    expect(k.undo[0]).not.toBe(DEFAULT_BINDINGS.undo[0]);
  });
});

describe("rebind", () => {
  it("swaps the chip for the new key", () => {
    const k = fresh();
    rebind(k, "redo", 0, b("u"));
    expect(k.redo.map((x) => x.key)).toEqual(["z", "u"]);
    expect(k.redo.some((x) => x.ctrl && x.key === "y")).toBe(false);
  });
  it("keeps every chip when the action already has the key on another chip", () => {
    const k = fresh();
    const before = JSON.parse(JSON.stringify(k.moveLeft));
    rebind(k, "moveLeft", 0, b("ArrowLeft"));
    expect(k.moveLeft).toEqual(before);
  });
  it("takes the key from another action", () => {
    const k = fresh();
    rebind(k, "lasso", 0, b("x"));
    expect(k.lasso).toEqual([b("x")]);
    expect(k.eraser).toEqual([]);
  });
  it("adds a chip when no index is given", () => {
    const k = fresh();
    rebind(k, "lasso", null, b("k"));
    expect(k.lasso).toEqual([b("l"), b("k")]);
  });
});
