// A PDF becomes a new note in a notebook: the file is kept beside the note (named by its
// content) and each page becomes a sheet, laid out by Settings at the time (doc/pdfImport.ts).
import { pdfImportPage, pdfMargin, titleFromFile, type PdfPageSize } from "../doc/pdfImport";
import type { PaperSize } from "../doc/sheets";
import type { PdfSettings } from "../settings/types";
import type { Library, PageEntry } from "./library";
import { assetName } from "./paths";

/** Reads a PDF's page sizes (pdf.js in the app); throws when it can't be read. */
export type PageSizer = (bytes: Uint8Array, asset: string) => Promise<PdfPageSize[]>;

export async function importPdf(lib: Library, courseId: string, file: { name: string; data: Uint8Array }, o: { size: PaperSize; pdf: PdfSettings }, sizes: PageSizer): Promise<PageEntry> {
  const asset = await assetName(file.data, "pdf");
  const pages = await sizes(file.data, asset);
  if (!pages.length) throw new Error("The PDF has no pages.");
  const margin = pdfMargin(o.pdf);
  return lib.importPage(courseId, titleFromFile(file.name), (id) => pdfImportPage(id, pages, asset, { size: o.size, margin }), [{ name: asset, data: file.data }]);
}
