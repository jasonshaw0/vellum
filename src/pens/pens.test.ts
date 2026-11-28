import { describe, expect, it } from "vitest";
import { BUILTINS } from "./builtins";
import { lookOf, sizeDotRadius } from "./look";
import { parsePresets } from "./parse";
import type { PenPreset } from "./types";
import { createPresetStore } from "./store";

describe("built-in presets", () => {
  it("has 7 unique, read-only pens", () => {
    expect(BUILTINS).toHaveLength(7);
    expect(new Set(BUILTINS.map((p) => p.id)).size).toBe(7);
    for (const p of BUILTINS) expect(p.builtin).toBe(true);
  });

  it("are all valid presets that parsing leaves unchanged", () => {
    // Parsing never trusts a "builtin:" id from storage, so restore id and flag before comparing.
    const parsed = parsePresets(BUILTINS).map((p, i) => ({ ...p, id: BUILTINS[i]!.id, builtin: true }));
    expect(parsed).toEqual(BUILTINS);
  });
});

describe("parsePresets", () => {
  it("fills missing fields from the matching built-in and clamps values", () => {
    const [p] = parsePresets([{ renderer: "outline", size: 99999 }]);
    const outline = BUILTINS.find((b) => b.renderer === "outline")!;
    expect(p!.size).toBe(4000);
    expect(p!.stabiliser).toEqual(outline.stabiliser);
    expect(p!.builtin).toBe(false);
  });

  it("never throws on junk", () => {
    for (const junk of [null, 5, "x", {}, [1, null, "a"], [{ renderer: "laser" }]]) expect(parsePresets(junk)).toEqual([]);
  });
});

describe("createPresetStore", () => {
  it("falls back to only the built-ins when saved data is corrupt", () => {
    for (const saved of ["not json", '{"x":1}', '[{"renderer":"laser"}]', null]) {
      expect(createPresetStore(saved).list()).toEqual(BUILTINS);
    }
  });

  it("round-trips a custom pen through serialize", () => {
    const store = createPresetStore(null);
    const mine = store.duplicate(BUILTINS[0]!.id, "Mine");
    store.rename(mine.id, "My pen");
    store.update({ ...store.get(mine.id)!, size: 5 });
    const reloaded = createPresetStore(store.serialize());
    expect(reloaded.get(mine.id)).toEqual({ ...mine, name: "My pen", size: 5 });
    expect(reloaded.list()).toHaveLength(8);
  });

  it("refuses to change or delete built-ins", () => {
    const store = createPresetStore(null);
    const b = BUILTINS[0]!;
    expect(() => store.update({ ...b, size: 9 })).toThrow();
    expect(() => store.rename(b.id, "x")).toThrow();
    expect(() => store.remove(b.id)).toThrow();
  });

  it("removes custom pens", () => {
    const store = createPresetStore(null);
    const mine = store.duplicate(BUILTINS[1]!.id, "Temp");
    store.remove(mine.id);
    expect(store.get(mine.id)).toBeUndefined();
  });
});

describe("parsePresets with hostile stabiliser kinds", () => {
  for (const kind of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
    it(`falls back to the built-in method for kind "${kind}"`, () => {
      const [p] = parsePresets([{ renderer: "outline", stabiliser: { method: { kind } } }]);
      expect(p!.stabiliser.method).toEqual(BUILTINS.find((b) => b.renderer === "outline")!.stabiliser.method);
    });
  }

  it("clamps spring drag above zero so the ink settles", () => {
    const [p] = parsePresets([{ renderer: "outline", stabiliser: { method: { kind: "spring", mass: 6, drag: 0 } } }]);
    expect(p!.stabiliser.method).toEqual({ kind: "spring", mass: 6, drag: 0.05 });
  });

  it("derives a look for every built-in", () => {
    expect(BUILTINS.map(lookOf)).toEqual(["fountain", "fineliner", "brush", "pencil", "highlighter", "ballpoint", "marker"]);
  });
  it("derives a look for old user pens from the renderer", () => {
    const copy = (id: string, over: Partial<PenPreset>) => ({ ...BUILTINS[0]!, look: undefined, id: "user:x", builtin: false, ...over });
    expect(lookOf(copy("", { renderer: "nib" }))).toBe("fountain");
    expect(lookOf(copy("", { renderer: "marker", layer: "under" }))).toBe("highlighter");
    expect(lookOf(copy("", { renderer: "stamp", look: "brush" }))).toBe("brush");
  });
  it("reads pens from before named inks: hex to the nearest ink, multiply to the under layer", () => {
    const [a, b] = parsePresets([
      { renderer: "outline", color: "#1b2a4a" },
      { renderer: "marker", color: "#123456", blend: "multiply" },
    ]);
    expect(a!.ink).toBe("navy");
    expect(b!.ink).toBe("#123456");
    expect(b!.layer).toBe("under");
  });
  it("parses look and drops an unknown one", () => {
    const [a, b] = parsePresets([{ ...BUILTINS[0], look: "pencil" }, { ...BUILTINS[0], look: "crayon" }]);
    expect(a!.look).toBe("pencil");
    expect(b!.look).toBeUndefined();
  });
  it("keeps size dots readable", () => {
    expect(sizeDotRadius(0.5)).toBe(1.6);
    expect(sizeDotRadius(40)).toBe(8);
  });
});

describe("engine-2 fields", () => {
  const base = BUILTINS.find((b) => b.id === "builtin:fineliner")!;
  it("keeps engine only when it is exactly 2", () => {
    expect(parsePresets([{ ...base, engine: 2 }])[0]!.engine).toBe(2);
    for (const engine of [3, "2", null, undefined]) expect(parsePresets([{ ...base, engine }])[0]!.engine).toBeUndefined();
  });
  it("keeps the tidy switches when they are booleans", () => {
    const [p] = parsePresets([{ ...base, cleanup: { strength: 0.4, hooks: true, loops: false } }]);
    expect(p!.cleanup).toEqual({ strength: 0.4, hooks: true, loops: false });
    const [q] = parsePresets([{ ...base, cleanup: { strength: 0.4, hooks: "yes", loops: 1 } }]);
    expect(q!.cleanup.hooks).toBe(base.cleanup.hooks);
    expect(q!.cleanup.loops).toBe(base.cleanup.loops);
  });
});

describe("an engine-2 snapshot's missing tidy switches", () => {
  it("were off (not the built-in's)", () => {
    const base = BUILTINS.find((b) => b.id === "builtin:fineliner")!;
    const [p] = parsePresets([{ ...base, engine: 2, cleanup: { strength: 0 } }]);
    expect(p!.cleanup).toEqual({ strength: 0, hooks: false, loops: false });
  });
});
