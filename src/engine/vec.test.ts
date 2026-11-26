import { describe, expect, it } from "vitest";
import { cumulativeLengths, dedupe, lerpSample } from "./vec";
import { line } from "./testing/synth";

describe("vec", () => {
  it("cumulativeLengths sums segment lengths", () => {
    expect(cumulativeLengths([{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: 3, y: 8 }])).toEqual([0, 5, 9]);
  });

  it("lerpSample interpolates every field", () => {
    expect(lerpSample({ x: 0, y: 0, p: 0, t: 0 }, { x: 10, y: 20, p: 1, t: 10 }, 0.5)).toEqual({ x: 5, y: 10, p: 0.5, t: 5 });
  });

  it("dedupe drops consecutive duplicates and keeps the last point", () => {
    const a = { x: 1, y: 1 };
    const b = { x: 2, y: 2 };
    const out = dedupe([a, { ...a }, b, { ...b }]);
    expect(out).toHaveLength(2);
    expect(out[1]).toEqual(b);
  });
});

describe("synth.line", () => {
  it("is deterministic and keeps jitter within bounds", () => {
    const a = line([0, 0], [100, 0], 11, { jitter: 2, seed: 1 });
    const b = line([0, 0], [100, 0], 11, { jitter: 2, seed: 1 });
    expect(a).toEqual(b);
    expect(a).toHaveLength(11);
    for (const s of a) expect(Math.abs(s.y)).toBeLessThanOrEqual(2);
  });
});
