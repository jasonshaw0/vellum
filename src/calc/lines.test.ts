import { describe, expect, it } from "vitest";
import type { Stroke } from "../doc/types";
import { BUILTINS } from "../pens/builtins";
import { groupLines } from "./lines";

let n = 0;
/** A stroke along the given points. */
const S = (...pts: [number, number][]): Stroke => ({ id: `s${++n}`, raw: pts.map(([x, y], i) => ({ x, y, p: 0.5, t: i })), pen: { ...BUILTINS[1]!, size: 2 }, seed: 1 });
const U = 40;

describe("grouping the pad's ink into lines", () => {
  it("keeps an integral with limits above and below, and its dx, as one line", () => {
    const sign = S([20, 0], [30, -40], [25, 60], [15, 110]);
    const upper = S([40, -50], [48, -35]); // above the sign's top
    const lower = S([10, 120], [18, 128]); // below its foot
    const body = S([60, 30], [90, 60]);
    const dx = S([100, 25], [130, 60]);
    const lines = groupLines([sign, upper, lower, body, dx], U);
    expect(lines).toHaveLength(1);
  });

  it("keeps a fraction's numerator, bar and denominator together", () => {
    const num = S([10, 0], [30, 25]);
    const bar = S([0, 40], [60, 41]);
    const den = S([15, 55], [35, 80]);
    const eq = S([80, 35], [100, 36]);
    expect(groupLines([num, bar, den, eq], U)).toHaveLength(1);
  });

  it("separates lines written one under the other, top to bottom", () => {
    const a1 = S([0, 0], [20, 30]), a2 = S([30, 10], [50, 30]);
    const b1 = S([0, 90], [20, 120]), b2 = S([30, 95], [50, 125]);
    const lines = groupLines([b2, a1, b1, a2], U);
    expect(lines).toHaveLength(2);
    expect(lines[0]!.strokes.map((s) => s.id).sort()).toEqual([a1.id, a2.id].sort());
  });

  it("doesn't join lines because of a descender that dips into the next", () => {
    const y = S([0, 10], [10, 30], [5, 58]); // a y whose tail goes low
    const next = S([30, 60], [50, 95]);
    expect(groupLines([y, next], U)).toHaveLength(2);
  });
});
