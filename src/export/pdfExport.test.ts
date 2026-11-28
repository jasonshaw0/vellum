import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { PAGE_WIDTH } from "../engine/constants";
import { SHEET_HEIGHT, type SheetLayout } from "../doc/sheets";
import { EXPORT_DPI, buildPdf, exportPlan, exportFileName, sheetPixels, unitsToPt, type ExportSheet } from "./pdfExport";

const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
const JPEG = Uint8Array.from(atob("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="), (c) => c.charCodeAt(0));
const at = (y: number) => ({ raw: [{ x: 10, y, p: 0.5, t: 0 }] });
const A4_PT = { w: (210 / 25.4) * 72, h: (297 / 25.4) * 72 };

describe("export plan", () => {
  it("makes one page per sheet, each the sheet's size", () => {
    const plan = exportPlan("a4", 3, []);
    expect(plan).toHaveLength(3);
    expect(plan[1]).toMatchObject({ index: 1, top: SHEET_HEIGHT.a4, bottom: 2 * SHEET_HEIGHT.a4, height: SHEET_HEIGHT.a4 });
    expect(unitsToPt(PAGE_WIDTH)).toBeCloseTo(A4_PT.w, 6);
  });

  it("keeps a PDF note's sheets at their own heights", () => {
    const l: SheetLayout = { size: "a4", specs: [{ h: 800 }, { h: 1900 }] };
    const plan = exportPlan(l, 3, []);
    expect(plan.map((s) => s.height)).toEqual([800, 1900, SHEET_HEIGHT.a4]);
    expect(plan[2]!.top).toBe(2700);
  });

  it("splits infinite paper into A4-height pages that cover the writing", () => {
    expect(exportPlan("infinite", 1, [])).toHaveLength(1);
    const plan = exportPlan("infinite", 1, [at(10), at(SHEET_HEIGHT.a4 * 2 + 100)]);
    expect(plan).toHaveLength(3);
    expect(plan.every((s) => s.height === SHEET_HEIGHT.a4)).toBe(true);
    expect(plan[2]).toMatchObject({ index: 0, top: 2 * SHEET_HEIGHT.a4 });
  });

  it("renders at about 200 dpi", () => {
    expect(EXPORT_DPI).toBe(200);
    const px = sheetPixels({ index: 0, top: 0, bottom: SHEET_HEIGHT.a4, height: SHEET_HEIGHT.a4 });
    expect(px.w).toBe(Math.round((210 / 25.4) * 200));
    expect(px.h).toBe(Math.round((SHEET_HEIGHT.a4 * 210) / PAGE_WIDTH / 25.4 * 200));
  });

  it("names the file after the note", () => {
    expect(exportFileName("Week 4: Sampling / notes")).toBe("Week 4 Sampling notes.pdf");
    expect(exportFileName("  ")).toBe("Note.pdf");
  });
});

describe("building the PDF", () => {
  it("puts each rendered sheet on a page of the sheet's size, in order", async () => {
    const plan: ExportSheet[] = exportPlan({ size: "a4", specs: [{ h: 630 }] }, 2, []);
    const seen: number[] = [];
    const progress: number[] = [];
    const bytes = await buildPdf(
      plan,
      async (s, i) => {
        seen.push(i);
        return i === 0 ? { data: JPEG, kind: "jpeg" } : { data: PNG, kind: "png" };
      },
      { title: "Week 4", onprogress: (done) => progress.push(done) },
    );
    expect(seen).toEqual([0, 1]);
    expect(progress).toEqual([1, 2]);
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getTitle()).toBe("Week 4");
    const [p0, p1] = doc.getPages();
    expect(p0!.getWidth()).toBeCloseTo(A4_PT.w, 3);
    expect(p0!.getHeight()).toBeCloseTo(unitsToPt(630), 3);
    expect(p1!.getHeight()).toBeCloseTo(A4_PT.h, 0);
  });
});
