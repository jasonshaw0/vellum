import { describe, expect, it } from "vitest";
import { PAGE_WIDTH } from "../engine/constants";
import { PDF_MARGIN, pdfImportPage, pdfMargin, pdfNoteSize, pdfSheetSpecs, titleFromFile } from "./pdfImport";
import { sheetBounds, sheetCount } from "./sheets";

const A4 = { w: 595, h: 842 };
const SLIDE = { w: 960, h: 540 };

describe("PDF import layout", () => {
  it("fills the page's width with a portrait page and puts the margin below it", () => {
    const [s] = pdfSheetSpecs([A4], "doc.pdf", 200);
    const h = (PAGE_WIDTH * A4.h) / A4.w;
    expect(s!.pdf!.rect).toEqual({ x: 0, y: 0, w: PAGE_WIDTH, h });
    expect(s!.h).toBeCloseTo(h + 200, 6);
    expect(s!.pdf!.page).toBe(0);
    expect(s!.pdf!.asset).toBe("doc.pdf");
  });

  it("shrinks a landscape page to leave the margin on its right", () => {
    const [s] = pdfSheetSpecs([SLIDE], "doc.pdf", 200);
    const w = PAGE_WIDTH - 200;
    expect(s!.pdf!.rect).toEqual({ x: 0, y: 0, w, h: (w * 540) / 960 });
    expect(s!.h).toBeCloseTo((w * 540) / 960, 6);
  });

  it("makes each sheet exactly the PDF page when there is no margin", () => {
    const specs = pdfSheetSpecs([A4, SLIDE], "doc.pdf", 0);
    expect(specs.map((s) => s.pdf!.rect.w)).toEqual([PAGE_WIDTH, PAGE_WIDTH]);
    expect(specs[1]!.h).toBeCloseTo((PAGE_WIDTH * 540) / 960, 6);
    expect(specs.map((s) => s.pdf!.page)).toEqual([0, 1]);
    expect(specs.every((s) => Math.abs(s.h - s.pdf!.rect.h) < 1e-9)).toBe(true);
  });

  it("treats a square page as portrait", () => {
    const [s] = pdfSheetSpecs([{ w: 500, h: 500 }], "x.pdf", 100);
    expect(s!.pdf!.rect.w).toBe(PAGE_WIDTH);
    expect(s!.h).toBeCloseTo(PAGE_WIDTH + 100, 6);
  });

  it("keeps freak page shapes to sheets a note can hold", () => {
    const [tall] = pdfSheetSpecs([{ w: 100, h: 5000 }], "x.pdf", 0);
    expect(tall!.h).toBeLessThanOrEqual(16000);
    expect(tall!.pdf!.rect.w / tall!.pdf!.rect.h).toBeCloseTo(100 / 5000, 6);
    const [wide] = pdfSheetSpecs([{ w: 5000, h: 10 }], "x.pdf", 0);
    expect(wide!.h).toBeGreaterThanOrEqual(60);
    expect(wide!.pdf!.rect.w).toBe(PAGE_WIDTH);
  });

  it("lays the sheets out one after another", () => {
    const specs = pdfSheetSpecs([A4, SLIDE, A4], "doc.pdf", PDF_MARGIN.medium);
    const l = { size: "a4" as const, specs };
    expect(sheetBounds(l, 1).top).toBeCloseTo(specs[0]!.h, 6);
    expect(sheetBounds(l, 2).top).toBeCloseTo(specs[0]!.h + specs[1]!.h, 6);
    expect(sheetBounds(l, 1).pdf!.page).toBe(1);
    expect(sheetCount(l, 1, [])).toBe(3);
  });

  it("takes the margin from Settings, none when writing outside is off", () => {
    expect(pdfMargin({ writeOutside: false, margin: "large" })).toBe(0);
    expect(pdfMargin({ writeOutside: true, margin: "small" })).toBe(PDF_MARGIN.small);
    expect(PDF_MARGIN.small).toBeLessThan(PDF_MARGIN.medium);
    expect(PDF_MARGIN.medium).toBeLessThan(PDF_MARGIN.large);
  });

  it("gives a PDF note the paper size from Settings, or A4 for infinite paper", () => {
    expect(pdfNoteSize("letter")).toBe("letter");
    expect(pdfNoteSize("infinite")).toBe("a4");
  });

  it("builds the note: one sheet per page, no ink", () => {
    const p = pdfImportPage("n1", [A4, A4], "doc.pdf", { size: "letter", margin: 0 });
    expect(p).toMatchObject({ id: "n1", size: "letter", sheets: 2, strokes: [] });
    expect(p.sheetSpecs).toHaveLength(2);
  });

  it("titles the note from the file name", () => {
    expect(titleFromFile("Lecture 3 - Fourier.pdf")).toBe("Lecture 3 - Fourier");
    expect(titleFromFile("C:\\slides\\week_2.PDF")).toBe("week_2");
    expect(titleFromFile("/home/a/notes.v2.pdf")).toBe("notes.v2");
    expect(titleFromFile(".pdf")).toBe("Imported PDF");
  });
});
