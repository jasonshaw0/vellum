import { describe, expect, it } from "vitest";
import { BUILTINS } from "./builtins";
import { applyFeel, FEELS, isFeel } from "./feel";

const fountain = BUILTINS.find((b) => b.id === "builtin:fountain")!;

describe("feel", () => {
  it("sets only smoothing and the tidy", () => {
    const p = applyFeel(fountain, "neat");
    expect(p.cleanup).toEqual(FEELS.neat.cleanup);
    expect(p.stabiliser).toEqual(FEELS.neat.stabiliser);
    for (const k of ["renderer", "pressure", "taper", "nib", "stamp", "ink", "size", "layer"] as const) expect(p[k]).toEqual(fountain[k]);
  });
  it("without a feel the pen is as it is", () => {
    expect(applyFeel(fountain, undefined)).toEqual(fountain);
  });
  it("never shares objects with the table", () => {
    const p = applyFeel(fountain, "steady");
    p.cleanup.strength = 0.99;
    expect(FEELS.steady.cleanup.strength).not.toBe(0.99);
  });
  it("knows its names", () => {
    expect(["exact", "natural", "steady", "neat"].every(isFeel)).toBe(true);
    expect(isFeel("bogus")).toBe(false);
    expect(isFeel(undefined)).toBe(false);
  });
  it("Exact does nothing on lift; Neat closes loops", () => {
    expect(FEELS.exact.cleanup).toEqual({ strength: 0, hooks: false, loops: false });
    expect(FEELS.exact.stabiliser.method.kind).toBe("none");
    expect(FEELS.neat.cleanup.loops).toBe(true);
  });
});

describe("built-in pens", () => {
  it("tidy lightly and trim hooks by default", () => {
    for (const id of ["fountain", "fineliner", "brush", "pencil", "ballpoint", "marker"]) {
      expect(BUILTINS.find((b) => b.id === `builtin:${id}`)!.cleanup).toEqual({ strength: 0.35, hooks: true, loops: false });
    }
    expect(BUILTINS.find((b) => b.id === "builtin:highlighter")!.cleanup).toEqual({ strength: 0.5, hooks: true, loops: false });
  });
});
