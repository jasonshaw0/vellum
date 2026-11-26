import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../settings/defaults";
import type { PaperSettings } from "../settings/types";
import { paperGeometry } from "./pattern";

const P = (over: Partial<PaperSettings>): PaperSettings => ({ ...DEFAULT_SETTINGS.paper, ...over });

describe("paperGeometry", () => {
  it("rules lines at each spacing inside the visible band", () =>
    expect(paperGeometry(P({ spacing: 50 }), 0, 160)).toEqual({ rows: [50, 100, 150], cols: [], dots: false, marginX: null }));
  it("adds columns for a grid, inside the page", () => {
    const g = paperGeometry(P({ pattern: "grid", spacing: 400 }), 0, 100);
    expect(g.cols).toEqual([400, 800, 1200]);
  });
  it("marks dots and the margin line", () => {
    const g = paperGeometry(P({ pattern: "dots", marginLine: true }), 0, 64);
    expect(g.dots).toBe(true);
    expect(g.marginX).toBe(128);
  });
  it("draws nothing on blank paper", () =>
    expect(paperGeometry(P({ pattern: "blank" }), 0, 500)).toEqual({ rows: [], cols: [], dots: false, marginX: null }));
});
