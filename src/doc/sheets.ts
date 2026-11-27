// A note is a stack of sheets of one paper size, laid out in one continuous coordinate
// space: sheet i covers y ∈ [i·H, (i+1)·H). Infinite paper is a single endless sheet.
// Each sheet has an unruled header band at the top, then a rule every `pitch` down to
// its bottom margin.
import { HEADER_BAND, PAGE_WIDTH } from "../engine/constants";
import type { RawSample } from "../engine/types";

export type PaperSize = "a4" | "letter" | "infinite";
export const PAPER_SIZES: readonly PaperSize[] = ["a4", "letter", "infinite"];
export const PAPER_SIZE_LABELS: Record<PaperSize, string> = { a4: "A4", letter: "Letter", infinite: "Infinite" };

/** Sheet height in page units for each size (width is always PAGE_WIDTH). */
export const SHEET_HEIGHT: Record<PaperSize, number> = {
  a4: Math.round((PAGE_WIDTH * 297) / 210),
  letter: Math.round((PAGE_WIDTH * 11) / 8.5),
  infinite: Infinity,
};

/** Clear paper below the last rule of a sheet. */
export const FOOT_BAND = 64;

export const isPaperSize = (v: unknown): v is PaperSize => typeof v === "string" && (PAPER_SIZES as readonly string[]).includes(v);

export interface SheetBounds {
  index: number;
  /** Top edge of the sheet. */
  top: number;
  /** Bottom edge (Infinity for infinite paper). */
  bottom: number;
  /** y of rule 0: the bottom of the header band. Rule n sits at ruleTop + n·pitch. */
  ruleTop: number;
}

export function sheetHeight(size: PaperSize): number {
  return SHEET_HEIGHT[size];
}

export function sheetOf(size: PaperSize, y: number): number {
  const h = SHEET_HEIGHT[size];
  return Number.isFinite(h) ? Math.max(0, Math.floor(y / h)) : 0;
}

export function sheetBounds(size: PaperSize, index: number): SheetBounds {
  const h = SHEET_HEIGHT[size];
  const i = Number.isFinite(h) ? Math.max(0, index) : 0;
  const top = Number.isFinite(h) ? i * h : 0;
  return { index: i, top, bottom: top + h, ruleTop: top + HEADER_BAND };
}

/** The last rule that fits on a sheet above its foot band (Infinity on infinite paper). */
export function lastLine(size: PaperSize, pitch: number): number {
  const h = SHEET_HEIGHT[size];
  return Number.isFinite(h) ? Math.max(1, Math.floor((h - HEADER_BAND - FOOT_BAND) / pitch)) : Infinity;
}

/** Which sheet a stroke belongs to: the one its first sample is on. */
export function strokeSheet(size: PaperSize, raw: readonly RawSample[]): number {
  return raw.length ? sheetOf(size, raw[0]!.y) : 0;
}

/** Sheets to show: at least the declared count, and every sheet that holds ink. */
export function sheetCount(size: PaperSize, declared: number, strokes: readonly { raw: readonly RawSample[] }[]): number {
  if (!Number.isFinite(SHEET_HEIGHT[size])) return 1;
  let n = Math.max(1, Math.floor(declared) || 1);
  for (const s of strokes) n = Math.max(n, strokeSheet(size, s.raw) + 1);
  return n;
}

/** Drops empty sheets from the end, keeping at least one (done when a note is opened). */
export function trimSheets(size: PaperSize, declared: number, strokes: readonly { raw: readonly RawSample[] }[]): number {
  if (!Number.isFinite(SHEET_HEIGHT[size])) return 1;
  let used = 0;
  for (const s of strokes) used = Math.max(used, strokeSheet(size, s.raw) + 1);
  return Math.max(1, Math.min(Math.max(1, Math.floor(declared) || 1), Math.max(used, 1)));
}
