// Draws one page of an export offscreen: the paper, the PDF page, pictures and ink, in the
// light theme with the inks as written, at EXPORT_DPI. Pages with a PDF or a picture are
// JPEG (photos and slides compress far better); pages of only ink and rules are PNG, which
// keeps the lines crisp and is small for flat paper. DOM-dependent.
import { sheetBounds, type LayoutLike } from "../doc/sheets";
import { PAGE_WIDTH } from "../engine/constants";
import { paintSheet, type PaperColors } from "../paper/sheetPaint";
import type { PaperSpec } from "../paper/pattern";
import { assets } from "../render/assets";
import { pdfPages } from "../render/pdf";
import { paintStrokes, type PreparedStroke } from "../render/prepared";
import { sheetPixels, type ExportSheet, type RenderedSheet } from "./pdfExport";

export interface ExportLook {
  spec: PaperSpec & { lineStrength: number };
  colors: PaperColors;
  fonts: { ui: string; serif: string };
}

const JPEG_QUALITY = 0.9;

/** `prepared`: the note's strokes, ready to paint (prepared once for the whole export). */
export async function renderExportSheet(s: ExportSheet, layout: LayoutLike, prepared: readonly PreparedStroke[], look: ExportLook): Promise<RenderedSheet> {
  const px = sheetPixels(s);
  const k = px.w / PAGE_WIDTH;
  const canvas = document.createElement("canvas");
  canvas.width = px.w;
  canvas.height = px.h;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(k, 0, 0, k, 0, -s.top * k);
  const sheet = sheetBounds(layout, s.index);
  paintSheet(ctx, sheet, { minY: s.top, maxY: s.bottom }, { spec: look.spec, colors: look.colors, header: null, scale: k, fonts: look.fonts });

  let photo = false;
  if (sheet.pdf) {
    const r = sheet.pdf.rect;
    const page = await pdfPages.renderPage(sheet.pdf.asset, sheet.pdf.page, Math.ceil(r.w * k));
    if (page) ctx.drawImage(page, r.x, sheet.top + r.y, r.w, r.h);
    photo = true;
  }

  // Strokes in this page's band; pictures are waited for, so none is left a placeholder.
  const list: PreparedStroke[] = [];
  for (const p of prepared) {
    const b = p.geom.bbox;
    if (b.maxY < s.top || b.minY > s.bottom || b.maxX < 0 || b.minX > PAGE_WIDTH) continue;
    list.push(p);
    if (p.image) {
      photo = true;
      await assets.whenReady(p.image.geom.asset, p.image.geom.mime);
    }
  }
  // Ink stays on its sheet, as on screen.
  const top = Math.max(s.top, sheet.top), bottom = Math.min(s.bottom, sheet.bottom);
  ctx.save();
  ctx.beginPath();
  ctx.rect(-1e5, top, 2e5, bottom - top);
  ctx.clip();
  paintStrokes(ctx, list, "light");
  ctx.restore();

  const kind = photo ? "jpeg" : "png";
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, kind === "jpeg" ? "image/jpeg" : "image/png", JPEG_QUALITY));
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("A page couldn't be drawn.");
  return { data: new Uint8Array(await blob.arrayBuffer()), kind };
}
