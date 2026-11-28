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
    const byId = (id: string) => s.tools.items.find((t) => t.id === id);
    // The seven fixed slots of older files become the case, in order.
    expect(s.tools.items.map((t) => t.kind)).toEqual(["fountain", "fineliner", "brush", "pencil", "highlighter", "shape", "eraser", "lasso"]);
    expect(byId("fountain")).toEqual({ id: "fountain", kind: "fountain", preset: "user:x", ink: "teal", mm: 3 });
    expect(byId("brush")).toMatchObject({ ink: "#abcdef" });
    expect(byId("pencil")).toMatchObject({ ink: "grey" });
    expect(s.tools.active).toBe("fountain");
    expect(s.tools.customInks).toHaveLength(8);
  });

  it("reads a case of any tools, dropping what is not a tool and keeping ids unique", () => {
    const s = parseSettings({
      version: 2,
      tools: {
        items: [
          { id: "a", kind: "fineliner", ink: "oxblood", mm: 0.4 },
          { id: "a", kind: "fineliner", ink: "blue" },
          { id: "e", kind: "eraser", mode: "stroke", backAfter: true, mm: 99 },
          { id: "x", kind: "laser" },
          { kind: "lasso", mode: "rect" },
        ],
        active: "e",
      },
    });
    expect(s.tools.items.map((t) => t.kind)).toEqual(["fineliner", "fineliner", "eraser", "lasso"]);
    expect(new Set(s.tools.items.map((t) => t.id)).size).toBe(4);
    expect(s.tools.items[2]).toEqual({ id: "e", kind: "eraser", mode: "stroke", backAfter: true, mm: 20 });
    expect(s.tools.items[3]).toMatchObject({ mode: "rect", backAfter: false });
    expect(s.tools.active).toBe("e");
    expect(parseSettings({ version: 2, tools: { items: [] } }).tools.items).toHaveLength(8);
  });
  it("keeps the paper, writing and keys of a version 1 file, and resets its tools and theme", () => {
    const s = parseSettings({ version: 1, paper: { spacing: 64, paperColor: "#ffffff" }, tools: { pinned: ["a"] }, appearance: { theme: "dark" } });
    expect(s.paper.pitch).toBe(45);
    expect(s.paper.paperColor).toBe("auto");
    expect(s.tools).toEqual(DEFAULT_SETTINGS.tools);
    expect(s.appearance.theme).toBe("light"); // version 1 was dark by default; the app starts light now
  });
});

describe("a pen tool's feel", () => {
  const withFeel = (feel: unknown) => {
    const items = DEFAULT_SETTINGS.tools.items.map((t, i) => (i === 0 ? { ...t, feel } : t));
    return parseSettings(JSON.parse(JSON.stringify({ ...DEFAULT_SETTINGS, tools: { ...DEFAULT_SETTINGS.tools, items } }))).tools.items[0] as { feel?: string };
  };
  it("is kept when valid", () => {
    expect(withFeel("neat").feel).toBe("neat");
  });
  it("is dropped when not", () => {
    expect("feel" in withFeel("bogus")).toBe(false);
    expect("feel" in withFeel(3)).toBe(false);
  });
});

describe("defaults for new axes", () => {
  it("are read field by field", () => {
    expect(parseSettings({ version: 2 }).axes).toEqual(DEFAULT_SETTINGS.axes);
    const s = parseSettings({ version: 2, axes: { tick: { x: 2, y: 0.5 }, grid: "minor", marks: false, numbers: 3, arrows: false } });
    expect(s.axes).toEqual({ tick: { x: 2, y: 0.5 }, grid: "minor", marks: false, numbers: DEFAULT_SETTINGS.axes.numbers, arrows: false });
    expect(parseSettings({ version: 2, axes: { tick: { x: -1, y: 1 }, grid: "lots" } }).axes).toMatchObject({ tick: "auto", grid: "none" });
  });
  it("let the shape tool draw axes", () => {
    const s = parseSettings({ version: 2, tools: { items: [{ id: "s", kind: "shape", shape: "axes" }] } });
    expect(s.tools.items[0]).toMatchObject({ shape: "axes" });
  });
});

describe("PDF import settings", () => {
  it("default to writing outside the PDF with a medium margin", () => {
    expect(DEFAULT_SETTINGS.pdf).toEqual({ writeOutside: true, margin: "medium" });
  });
  it("keep valid values and replace bad ones", () => {
    expect(parseSettings({ version: 2, pdf: { writeOutside: false, margin: "large" } }).pdf).toEqual({ writeOutside: false, margin: "large" });
    expect(parseSettings({ version: 2, pdf: { writeOutside: "yes", margin: "huge" } }).pdf).toEqual(DEFAULT_SETTINGS.pdf);
    expect(parseSettings({ version: 2 }).pdf).toEqual(DEFAULT_SETTINGS.pdf);
  });
});
