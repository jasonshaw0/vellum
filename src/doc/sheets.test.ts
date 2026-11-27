import { describe, expect, it } from "vitest";
import { HEADER_BAND } from "../engine/constants";
import { PageDoc } from "./pageDoc";
import { FOOT_BAND, SHEET_HEIGHT, lastLine, sheetBounds, sheetCount, sheetOf, trimSheets } from "./sheets";

const at = (y: number) => ({ raw: [{ x: 10, y, p: 0.5, t: 0 }] });

describe("sheets", () => {
  it("lays sheets out one after another, A4 and Letter at the page's width", () => {
    expect(SHEET_HEIGHT.a4).toBe(1584);
    expect(SHEET_HEIGHT.letter).toBe(1449);
    expect(sheetOf("a4", 1583)).toBe(0);
    expect(sheetOf("a4", 1584)).toBe(1);
    expect(sheetBounds("a4", 2)).toEqual({ index: 2, top: 3168, bottom: 4752, ruleTop: 3168 + HEADER_BAND });
    expect(sheetOf("infinite", 1e9)).toBe(0);
  });

  it("fits whole rules between the header and foot bands", () => {
    const n = lastLine("a4", 40);
    expect(HEADER_BAND + n * 40).toBeLessThanOrEqual(SHEET_HEIGHT.a4 - FOOT_BAND);
    expect(HEADER_BAND + (n + 1) * 40).toBeGreaterThan(SHEET_HEIGHT.a4 - FOOT_BAND);
    expect(lastLine("infinite", 40)).toBe(Infinity);
  });

  it("counts the declared sheets, or more when ink reaches further", () => {
    expect(sheetCount("a4", 1, [at(10), at(1600 * 2)])).toBe(3);
    expect(sheetCount("a4", 4, [at(10)])).toBe(4);
    expect(sheetCount("infinite", 9, [at(99999)])).toBe(1);
  });

  it("trims empty sheets at the end, keeping one", () => {
    expect(trimSheets("a4", 5, [at(10)])).toBe(1);
    expect(trimSheets("a4", 5, [at(1700)])).toBe(2);
    expect(trimSheets("a4", 5, [])).toBe(1);
  });

  it("grows a note when writing reaches a new sheet, and saves the count", () => {
    const d = new PageDoc({ id: "n", size: "a4", sheets: 1, strokes: [] });
    expect(d.ensureSheets(3)).toBe(true);
    expect(d.sheets).toBe(3);
    expect(d.toPage().sheets).toBe(3);
    expect(d.ensureSheets(2)).toBe(false);
    expect(new PageDoc({ id: "i", size: "infinite", sheets: 1, strokes: [] }).ensureSheets(2)).toBe(false);
  });
});
