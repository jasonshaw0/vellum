import { describe, expect, it } from "vitest";
import { line } from "../engine/testing/synth";
import { BUILTINS } from "../pens/builtins";
import { clipBox, pasteStrokes, type Clip } from "./clipboard";
import { imageStroke } from "./image";
import type { Stroke } from "./types";

const ink: Stroke = { id: "a", raw: line([100, 100], [200, 140], 10, { p: 0.5 }), pen: structuredClone(BUILTINS[1]!), seed: 1 };
const img = imageStroke("m", { asset: "f.png", mime: "image/png", a: { x: 300, y: 300 }, b: { x: 400, y: 350 }, rot: 0, flipX: false, flipY: false });

describe("clipboard", () => {
  const clip: Clip = { id: "c1", strokes: [ink, img], assets: new Map(), box: clipBox([ink, img]), fromNote: "n1" };

  it("knows the box of what it holds", () => {
    expect(clip.box).toEqual({ minX: 100, minY: 100, maxX: 400, maxY: 350 });
  });

  it("pastes copies with new ids, nudged by the offset", () => {
    const out = pasteStrokes(clip, null, 24);
    expect(out.map((s) => s.id)).not.toContain("a");
    expect(new Set(out.map((s) => s.id)).size).toBe(2);
    expect(out[0]!.raw[0]).toMatchObject({ x: 124, y: 124 });
    expect(out[1]!.image!.a).toEqual({ x: 324, y: 324 });
  });

  it("or centred on a point", () => {
    const out = pasteStrokes(clip, { x: 1000, y: 1000 }, 24);
    const b = clipBox(out);
    expect((b.minX + b.maxX) / 2).toBeCloseTo(1000, 9);
    expect((b.minY + b.maxY) / 2).toBeCloseTo(1000, 9);
  });
});
