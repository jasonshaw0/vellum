// Export: a note as a flattened PDF, one page per sheet. Each sheet is rendered to a picture
// (exportRender.ts, in the app) and placed on a page of the sheet's size. Infinite paper is
// cut into A4-height pages that cover the writing. Pure apart from pdf-lib, so the page count
// and sizes are tested in node with a stand-in renderer.
import { PAGE_WIDTH } from "../engine/constants";
import { SHEET_HEIGHT, sheetBounds, sheetHeightAt, type LayoutLike } from "../doc/sheets";
import type { RawSample } from "../engine/types";

/** Pixels per inch of the rendered sheets. */
export const EXPORT_DPI = 200;
/** A4 is 210 mm wide, like the page. */
const MM_PER_UNIT = 210 / PAGE_WIDTH;
/** Room kept below the lowest ink on infinite paper. */
const INFINITE_PAD = 48;

/** One page of the export: part of the note, `top` to `bottom` (page units), on sheet `index`. */
export interface ExportSheet {
  index: number;
  top: number;
  bottom: number;
  height: number;
}

export const unitsToPt = (u: number) => ((u * MM_PER_UNIT) / 25.4) * 72;

/** The picture's size for a page at EXPORT_DPI. */
export function sheetPixels(s: ExportSheet): { w: number; h: number } {
  const px = (u: number) => Math.max(1, Math.round(((u * MM_PER_UNIT) / 25.4) * EXPORT_DPI));
  return { w: px(PAGE_WIDTH), h: px(s.height) };
}

/** The pages: one per sheet, or A4-height slices of infinite paper down to the lowest ink. */
export function exportPlan(l: LayoutLike, sheets: number, strokes: readonly { raw: readonly RawSample[] }[]): ExportSheet[] {
  const size = typeof l === "string" ? l : l.size;
  if (size === "infinite") {
    let bottom = 0;
    for (const s of strokes) for (const q of s.raw) bottom = Math.max(bottom, q.y);
    const h = SHEET_HEIGHT.a4;
    const n = Math.max(1, Math.ceil((bottom + INFINITE_PAD) / h));
    return Array.from({ length: n }, (_, i) => ({ index: 0, top: i * h, bottom: (i + 1) * h, height: h }));
  }
  return Array.from({ length: Math.max(1, sheets) }, (_, i) => {
    const b = sheetBounds(l, i);
    return { index: i, top: b.top, bottom: b.bottom, height: sheetHeightAt(l, i) };
  });
}

export type RenderedSheet = { data: Uint8Array; kind: "jpeg" | "png" };

/** Renders every page in turn and puts it on a PDF page of its size; returns the PDF's bytes. */
export async function buildPdf(plan: readonly ExportSheet[], render: (s: ExportSheet, i: number) => Promise<RenderedSheet>, o: { title: string; onprogress?: (done: number, total: number) => void }): Promise<Uint8Array> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle(o.title);
  doc.setCreator("Vellum");
  doc.setProducer("Vellum");
  for (const [i, s] of plan.entries()) {
    const pic = await render(s, i);
    const img = pic.kind === "jpeg" ? await doc.embedJpg(pic.data) : await doc.embedPng(pic.data);
    const w = unitsToPt(PAGE_WIDTH), h = unitsToPt(s.height);
    doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
    o.onprogress?.(i + 1, plan.length);
  }
  return doc.save();
}

/** A file name from the note's title, safe on every system. */
export function exportFileName(title: string): string {
  // eslint-disable-next-line no-control-regex
  const t = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "").slice(0, 120);
  return `${t || "Note"}.pdf`;
}
