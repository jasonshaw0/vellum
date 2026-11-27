import { describe, expect, it } from "vitest";
import { HEADER_BAND, MARGIN_INSET, PAGE_WIDTH } from "../engine/constants";
import { FOOT_BAND, sheetBounds } from "../doc/sheets";
import { paperGeometry, type PaperSpec } from "./pattern";

const P = (over: Partial<PaperSpec>): PaperSpec => ({ pattern: "ruled", pitch: 50, marginLine: false, ...over });
const inf = sheetBounds("infinite", 0);

describe("paperGeometry", () => {
  it("rules lines every pitch below the header band, inside the visible band", () =>
    expect(paperGeometry(P({}), inf, 0, HEADER_BAND + 160)).toEqual({
      rows: [HEADER_BAND + 50, HEADER_BAND + 100, HEADER_BAND + 150],
      cols: [],
      dots: false,
      marginX: null,
    }));
  it("stops above the foot band of a sheet and starts again on the next", () => {
    const s2 = sheetBounds("a4", 1);
    const g = paperGeometry(P({}), s2, s2.top, s2.bottom);
    expect(g.rows[0]).toBe(s2.top + HEADER_BAND + 50);
    expect(g.rows.at(-1)!).toBeLessThanOrEqual(s2.bottom - FOOT_BAND);
  });
  it("adds columns for a grid, inside the page", () => {
    const g = paperGeometry(P({ pattern: "grid", pitch: 400 }), inf, 0, 100);
    expect(g.cols).toEqual([400, 800]);
    expect(g.cols.every((x) => x < PAGE_WIDTH)).toBe(true);
  });
  it("draws the margin line on lined paper only", () => {
    const g = paperGeometry(P({ pattern: "dots", marginLine: true }), inf, 0, 64);
    expect(g.dots).toBe(true);
    expect(g.marginX).toBeNull();
    expect(paperGeometry(P({ pattern: "grid", marginLine: true }), inf, 0, 64).marginX).toBeNull();
    expect(paperGeometry(P({ pattern: "ruled", marginLine: true }), inf, 0, 64).marginX).toBe(MARGIN_INSET);
    expect(paperGeometry(P({ pattern: "ruled", marginLine: false }), inf, 0, 64).marginX).toBeNull();
  });
  it("draws nothing on blank paper", () =>
    expect(paperGeometry(P({ pattern: "blank" }), inf, 0, 500)).toEqual({ rows: [], cols: [], dots: false, marginX: null }));
});
