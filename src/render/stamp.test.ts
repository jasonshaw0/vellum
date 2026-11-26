import { describe, expect, it } from "vitest";
import { placeStamps } from "./stamp";
import { resample } from "../engine/geometry";
import { line } from "../engine/testing/synth";
import type { StrokePoint } from "../engine/types";

const straight = (): StrokePoint[] => resample(line([0, 0], [100, 0], 2, { p: 0.5 }), 1).map((q) => ({ ...q, w: 4 }));

describe("placeStamps", () => {
  it("is deterministic for a given seed", () => {
    const cfg = { spacing: 0.5, jitter: 0.3 };
    expect(placeStamps(straight(), cfg, 0.8, 42)).toEqual(placeStamps(straight(), cfg, 0.8, 42));
  });

  it("spaces stamps by spacing x width", () => {
    const n = placeStamps(straight(), { spacing: 0.5, jitter: 0 }, 1, 1).length;
    expect(n).toBeGreaterThanOrEqual(49);
    expect(n).toBeLessThanOrEqual(52);
  });

  it("puts stamps on the centreline when jitter is 0", () => {
    for (const s of placeStamps(straight(), { spacing: 0.5, jitter: 0 }, 1, 1)) expect(Math.abs(s.y)).toBeLessThan(1e-9);
  });

  it("stamps a dot", () => {
    expect(placeStamps([{ x: 1, y: 1, p: 0.5, t: 0, w: 3 }], { spacing: 0.3, jitter: 0.2 }, 1, 1).length).toBeGreaterThanOrEqual(1);
  });
});
