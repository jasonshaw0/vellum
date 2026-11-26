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
    const s = parseSettings({ paper: { pattern: "grid", paperColor: "red", spacing: 9999 }, writing: { stripLines: "2" } });
    expect(s.paper.pattern).toBe("grid");
    expect(s.paper.paperColor).toBe(DEFAULT_SETTINGS.paper.paperColor);
    expect(s.paper.spacing).toBe(128);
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
  it("keeps only strings in tool lists and caps recent colours", () => {
    const s = parseSettings({ tools: { pinned: ["a", 3, null, "eraser"], recentColors: Array(12).fill("#112233") } });
    expect(s.tools.pinned).toEqual(["a", "eraser"]);
    expect(s.tools.recentColors).toHaveLength(8);
  });
});
