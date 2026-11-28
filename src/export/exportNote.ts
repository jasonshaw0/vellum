// Export PDF…: every sheet of the open note rendered and put into one PDF, then saved where
// the user picks.
import type { PageDoc } from "../doc/pageDoc";
import { prepareStroke } from "../render/prepared";
import { buildPdf, exportFileName, exportPlan } from "./pdfExport";
import { renderExportSheet, type ExportLook } from "./exportRender";
import { savePdfFile } from "./save";

export type ExportResult = "saved" | "cancelled";

export class ExportCancelled extends Error {}

export async function exportNotePdf(doc: PageDoc, title: string, look: ExportLook, o: { onprogress(done: number, total: number): void; cancelled(): boolean }): Promise<ExportResult> {
  const strokes = doc.strokes;
  const plan = exportPlan(doc.layout, doc.sheets, strokes);
  const prepared = strokes.map((s) => prepareStroke(s, true));
  o.onprogress(0, plan.length);
  let bytes: Uint8Array;
  try {
    bytes = await buildPdf(
      plan,
      async (s) => {
        if (o.cancelled()) throw new ExportCancelled();
        return renderExportSheet(s, doc.layout, prepared, look);
      },
      { title, onprogress: o.onprogress },
    );
  } catch (e) {
    if (e instanceof ExportCancelled) return "cancelled";
    throw e;
  }
  if (o.cancelled()) return "cancelled";
  return (await savePdfFile(bytes, exportFileName(title))) ? "saved" : "cancelled";
}
