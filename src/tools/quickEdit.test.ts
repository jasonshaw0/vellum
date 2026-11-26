import { describe, expect, it } from "vitest";
import { createPresetStore } from "../pens/store";
import { DEFAULT_SETTINGS } from "../settings/defaults";
import type { ToolSettings } from "../settings/types";
import { quickEdit } from "./quickEdit";
import { ERASER, LASSO } from "./tray";

const BALL = "builtin:ballpoint";
const FINE = "builtin:fineliner";
const T = (pinned: string[]): ToolSettings => ({ ...DEFAULT_SETTINGS.tools, pinned, known: [...pinned] });

describe("quickEdit", () => {
  it("copies a built-in on its first edit, in its slot, and unpins the built-in", () => {
    const store = createPresetStore(null);
    const r = quickEdit(store, T([FINE, BALL, ERASER]), BALL, BALL, { color: "#FF0000", size: 5 });
    expect(r.id).not.toBe(BALL);
    const copy = store.get(r.id)!;
    expect(copy.name).toBe("Ballpoint 2");
    expect(copy.builtin).toBe(false);
    expect(copy.color).toBe("#ff0000");
    expect(copy.size).toBe(5);
    expect(r.tools.pinned).toEqual([FINE, r.id, ERASER]);
    expect(r.activeId).toBe(r.id);
    expect(store.get(BALL)!.color).toBe("#1b2a4a");
  });

  it("names the copy with the next free number", () => {
    const store = createPresetStore(null);
    store.duplicate(BALL, "Ballpoint 2");
    const r = quickEdit(store, T([BALL]), BALL, BALL, { size: 3 });
    expect(store.get(r.id)!.name).toBe("Ballpoint 3");
  });

  it("keeps the active pen when the edited built-in is not the active one", () => {
    const store = createPresetStore(null);
    const r = quickEdit(store, T([FINE, BALL]), FINE, BALL, { size: 3 });
    expect(r.activeId).toBe(FINE);
    expect(r.tools.pinned).toEqual([FINE, r.id]);
  });

  it("edits the copy in place on the next edit", () => {
    const store = createPresetStore(null);
    const first = quickEdit(store, T([BALL]), BALL, BALL, { color: "#00ff00", size: 4 });
    const count = store.list().length;
    const second = quickEdit(store, first.tools, first.activeId, first.id, { color: "#0000ff", size: 6 });
    expect(second.id).toBe(first.id);
    expect(store.list()).toHaveLength(count);
    expect(store.get(first.id)).toMatchObject({ color: "#0000ff", size: 6 });
    expect(second.tools.pinned).toEqual([first.id]);
  });

  it("keeps the pen's colour when only the size changes", () => {
    const store = createPresetStore(null);
    const first = quickEdit(store, T([BALL]), BALL, BALL, { color: "#00ff00", size: 4 });
    quickEdit(store, first.tools, first.activeId, first.id, { size: 7 });
    expect(store.get(first.id)).toMatchObject({ color: "#00ff00", size: 7 });
  });

  it("pins the copy of a built-in that was not pinned at the end, like any new pen", () => {
    const store = createPresetStore(null);
    const r = quickEdit(store, T([FINE, ERASER]), BALL, BALL, { size: 3 });
    expect(store.get(r.id)!.name).toBe("Ballpoint 2");
    expect(r.tools.pinned).toEqual([FINE, ERASER, r.id]);
    expect(r.activeId).toBe(r.id);
  });

  it("sets the eraser radius without touching the pens", () => {
    const store = createPresetStore(null);
    const count = store.list().length;
    const tools = T([BALL, ERASER]);
    const r = quickEdit(store, tools, BALL, ERASER, { size: 9 });
    expect(r).toEqual({ id: ERASER, activeId: BALL, tools: { ...tools, eraserRadius: 9 } });
    expect(tools.eraserRadius).toBe(DEFAULT_SETTINGS.tools.eraserRadius);
    expect(store.list()).toHaveLength(count);
  });

  it("does nothing for the lasso or a pen that no longer exists", () => {
    const store = createPresetStore(null);
    const tools = T([BALL, LASSO]);
    expect(quickEdit(store, tools, BALL, LASSO, { size: 3 })).toEqual({ id: LASSO, activeId: BALL, tools });
    expect(quickEdit(store, tools, BALL, "u:gone", { size: 3 })).toEqual({ id: "u:gone", activeId: BALL, tools });
  });
});
