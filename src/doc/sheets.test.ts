import { describe, expect, it } from "vitest";
import { HEADER_BAND } from "../engine/constants";
import { PageDoc } from "./pageDoc";
import { FOOT_BAND, SHEET_HEIGHT, lastLine, sheetBounds, sheetCount, sheetHeightAt, sheetOf, sheetSpec, sheetTop, trimSheets, type SheetLayout } from "./sheets";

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

describe("sheets of different heights (imported PDF pages)", () => {
  const pdf = (page: number, h: number) => ({ h, pdf: { asset: "a.pdf", page, rect: { x: 0, y: 0, w: 1120, h } } });
  const l: SheetLayout = { size: "a4", specs: [pdf(0, 630), pdf(1, 1449)] };

  it("stacks each sheet at its own height, then plain sheets of the note's size", () => {
    expect([0, 1, 2, 3].map((i) => sheetTop(l, i))).toEqual([0, 630, 2079, 2079 + SHEET_HEIGHT.a4]);
    expect(sheetHeightAt(l, 1)).toBe(1449);
    expect(sheetHeightAt(l, 2)).toBe(SHEET_HEIGHT.a4);
    expect(sheetOf(l, 700)).toBe(1);
    expect(sheetOf(l, 629)).toBe(0);
    expect(sheetOf(l, 2079 + SHEET_HEIGHT.a4 + 5)).toBe(3);
    expect(sheetSpec(l, 1)?.pdf?.page).toBe(1);
    expect(sheetSpec(l, 2)).toBeNull();
  });

  it("a PDF sheet has no header band", () => {
    const b = sheetBounds(l, 1);
    expect(b).toMatchObject({ index: 1, top: 630, bottom: 2079, ruleTop: 630 });
    expect(b.pdf?.page).toBe(1);
  });

  it("never trims the PDF's sheets", () => {
    expect(trimSheets(l, 1, [])).toBe(2);
    expect(sheetCount(l, 1, [])).toBe(2);
    expect(sheetCount(l, 1, [at(2079 + 10)])).toBe(3);
  });

  it("without specs, a layout is exactly the paper size", () => {
    const plain: SheetLayout = { size: "a4" };
    for (let i = 0; i < 6; i++) expect(sheetBounds(plain, i)).toEqual(sheetBounds("a4", i));
    for (const y of [0, 1583, 1584, 9000]) expect(sheetOf(plain, y)).toBe(sheetOf("a4", y));
    expect(lastLine(plain, 40)).toBe(lastLine("a4", 40));
    expect(sheetBounds({ size: "infinite" }, 0)).toEqual(sheetBounds("infinite", 0));
  });
});
