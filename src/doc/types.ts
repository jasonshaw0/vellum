import type { ImageGeom } from "./image";
import type { RawSample } from "../engine/types";
import type { PenPreset } from "../pens/types";
import type { Shape } from "./shapes";
import type { PaperSize, SheetSpec } from "./sheets";

/** A stroke keeps what the pen reported plus a copy of the pen it was written with. */
export interface Stroke {
  id: string;
  raw: RawSample[];
  pen: PenPreset;
  seed: number;
  /**
   * Screen px per page unit while it was written (the zoom then): the tidy and the smoothing
   * work at the size the hand moved. Absent on strokes from before it was recorded.
   */
  hand?: number;
  /** A shape (line, arrow, rectangle, ellipse): drawn from this, its raw samples run along its outline. */
  shape?: Shape;
  /** An image: drawn from its file; its raw samples run around its outline. */
  image?: ImageGeom;
}

/**
 * A note (a "page" in the library): sheets of one paper size and every stroke on them,
 * in one coordinate space (see sheets.ts). `id` is also its file name.
 */
export interface Page {
  id: string;
  size: PaperSize;
  /** Sheets in the note; trailing empty ones are trimmed when it is opened. */
  sheets: number;
  strokes: Stroke[];
  /** A note made from a PDF: its first sheets, one per PDF page (see sheets.ts). */
  sheetSpecs?: SheetSpec[];
}

export function emptyPage(id: string, size: PaperSize = "a4"): Page {
  return { id, size, sheets: 1, strokes: [] };
}
