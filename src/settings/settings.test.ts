import { describe, expect, it } from "vitest";
import { DEFAULT_BINDINGS } from "../keys/binding";
import { DEFAULT_SETTINGS } from "./defaults";
import { parseSettings } from "./parse";

describe("parseSettings", () => {
  it("gives defaults for nothing or garbage", () => {
    expect(parseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("nope")).toEqual(DEFAULT_SETTINGS);
  });
  it("keeps valid fields and replaces bad ones one by one", () => {
    const s = parseSettings({ version: 2, paper: { pattern: "grid", paperColor: "red", pitch: 9999, size: "a3" }, writing: { stripLines: "2" } });
    expect(s.paper.pattern).toBe("grid");
    expect(s.paper.paperColor).toBe(DEFAULT_SETTINGS.paper.paperColor);
    expect(s.paper.pitch).toBe(64);
    expect(s.paper.size).toBe("a4");
    expect(s.writing.stripLines).toBe(1.6);
  });
  it("cleans key bindings", () => {
    const k = (key: string) => ({ key, ctrl: false, alt: false, shift: false, meta: false });
    const s = parseSettings({ keys: { nonsense: [k("q")], zoomIn: [k("q"), k("q"), k("w"), k("r")], undo: [], redo: ["x"] } });
    expect(s.keys.zoomIn).toHaveLength(2);
    expect(s.keys.zoomIn[1]!.key).toBe("w");
    expect(s.keys.undo).toEqual([]);
    expect(s.keys.redo).toEqual([]);
    expect(s.keys.eraser).toEqual(DEFAULT_BINDINGS.eraser);
    expect("nonsense" in s.keys).toBe(false);
  });
  it("cleans tool slots and caps custom inks", () => {
    const s = parseSettings({
      version: 2,
      tools: {
        slots: { fountain: { preset: "user:x", ink: "teal", mm: 99 }, brush: { ink: "#ABCDEF" }, pencil: { ink: "plaid" } },
        active: "laser",
        customInks: [...Array(12).fill("#112233").map((c, i) => c.slice(0, 6) + i), 5],
      },
    });
    expect(s.tools.slots.fountain).toEqual({ preset: "user:x", ink: "teal", mm: 3 });
    expect(s.tools.slots.brush.ink).toBe("#abcdef");
    expect(s.tools.slots.pencil.ink).toBe("grey");
    expect(s.tools.active).toBe("fountain");
    expect(s.tools.customInks).toHaveLength(8);
  });
  it("keeps the paper, writing and keys of a version 1 file, and resets its tools and theme", () => {
    const s = parseSettings({ version: 1, paper: { spacing: 64, paperColor: "#ffffff" }, tools: { pinned: ["a"] }, appearance: { theme: "dark" } });
    expect(s.paper.pitch).toBe(45);
    expect(s.paper.paperColor).toBe("auto");
    expect(s.tools).toEqual(DEFAULT_SETTINGS.tools);
    expect(s.appearance.theme).toBe("light"); // version 1 was dark by default; the app starts light now
  });
});
