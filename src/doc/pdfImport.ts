// A note made from a PDF: one sheet per PDF page, each the page's shape at the page's width.
// "Write outside the PDF" (Settings) leaves a margin of paper beside each page: to the right
// of a landscape page (which shrinks to make room), below a portrait one (which keeps the
// full width). Decided at import and kept in the note's sheet specs.
import { PAGE_WIDTH } from "../engine/constants";
import type { PdfMargin, PdfSettings } from "../settings/types";
import type { PaperSize, SheetSpec } from "./sheets";
import type { Page } from "./types";

/** Margin sizes in page units (about 30, 52 and 79 mm). */
export const PDF_MARGIN: Record<PdfMargin, number> = { small: 160, medium: 280, large: 420 };

/** A sheet stays between these heights (the note format refuses anything outside 50–20000). */
const MIN_SHEET = 60;
const MAX_SHEET = 16000;

/** A PDF page's size (points, after its own rotation). */
export interface PdfPageSize {
  w: number;
  h: number;
}

export function pdfMargin(s: PdfSettings): number {
  return s.writeOutside ? PDF_MARGIN[s.margin] : 0;
}

/** Infinite paper has no sheets to put pages on: such a note gets A4 sheets after its PDF pages. */
export function pdfNoteSize(size: PaperSize): PaperSize {
  return size === "infinite" ? "a4" : size;
}

/** One sheet per page; `margin` in page units (0: the sheet is exactly the page). */
export function pdfSheetSpecs(pages: readonly PdfPageSize[], asset: string, margin: number): SheetSpec[] {
  return pages.map((pg, page) => {
    const aspect = pg.w > 0 && pg.h > 0 ? pg.h / pg.w : Math.SQRT2;
    const landscape = aspect < 1;
    let w = landscape ? Math.max(PAGE_WIDTH / 4, PAGE_WIDTH - margin) : PAGE_WIDTH;
    let h = w * aspect;
    // A very tall page narrows so the sheet stays one a note can hold.
    const room = MAX_SHEET - (landscape ? 0 : margin);
    if (h > room) {
      h = room;
      w = h / aspect;
    }
    const sheet = Math.max(MIN_SHEET, landscape ? h : h + margin);
    return { h: sheet, pdf: { asset, page, rect: { x: 0, y: 0, w, h } } };
  });
}

/** The new note: the PDF's pages as its first sheets, nothing written yet. */
export function pdfImportPage(id: string, pages: readonly PdfPageSize[], asset: string, o: { size: PaperSize; margin: number }): Page {
  const sheetSpecs = pdfSheetSpecs(pages, asset, o.margin);
  return { id, size: pdfNoteSize(o.size), sheets: Math.max(1, sheetSpecs.length), strokes: [], sheetSpecs };
}

/** "Lecture 3.pdf" -> "Lecture 3" (any folders and the extension dropped). */
export function titleFromFile(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const t = base.replace(/\.pdf$/i, "").trim();
  return t || "Imported PDF";
}
