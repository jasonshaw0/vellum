// A note is a stack of sheets laid out in one continuous coordinate space, one after
// another. Most notes have sheets of one paper size: sheet i covers y ∈ [i·H, (i+1)·H).
// Infinite paper is a single endless sheet. A note made from a PDF starts with one sheet
// per PDF page, each its own height (`SheetLayout.specs`), then plain sheets of its size.
// A plain sheet has an unruled header band at the top, then a rule every `pitch` down to
// its bottom margin; a PDF sheet has no header band.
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

/** One sheet that isn't plain paper: its height, and the PDF page it shows (sheet-local rect). */
export interface SheetSpec {
  h: number;
  pdf?: { asset: string; page: number; rect: { x: number; y: number; w: number; h: number } };
}

/** How a note's sheets are laid out: `specs` for the first sheets, then plain sheets of `size`. */
export interface SheetLayout {
  size: PaperSize;
  specs?: readonly SheetSpec[];
}

/** A paper size alone is the layout of a note without special sheets. */
export type LayoutLike = SheetLayout | PaperSize;
const lay = (l: LayoutLike): SheetLayout => (typeof l === "string" ? { size: l } : l);
const specsOf = (l: SheetLayout) => (Number.isFinite(SHEET_HEIGHT[l.size]) ? (l.specs ?? []) : []);

export interface SheetBounds {
  index: number;
  /** Top edge of the sheet. */
  top: number;
  /** Bottom edge (Infinity for infinite paper). */
  bottom: number;
  /** y of rule 0: the bottom of the header band (the top, on a PDF sheet). Rule n sits at ruleTop + n·pitch. */
  ruleTop: number;
  /** The PDF page this sheet shows (only on PDF sheets). */
  pdf?: SheetSpec["pdf"];
}

/** Height of a plain sheet of this size. */
export function sheetHeight(size: PaperSize): number {
  return SHEET_HEIGHT[size];
}

/** Sheet i's height. */
export function sheetHeightAt(l: LayoutLike, i: number): number {
  const L = lay(l);
  return specsOf(L)[i]?.h ?? SHEET_HEIGHT[L.size];
}

/** Sheet i's spec; null for a plain sheet. */
export function sheetSpec(l: LayoutLike, i: number): SheetSpec | null {
  return specsOf(lay(l))[i] ?? null;
}

/** Top edge of sheet i. */
export function sheetTop(l: LayoutLike, i: number): number {
  const L = lay(l);
  const h = SHEET_HEIGHT[L.size];
  if (!Number.isFinite(h)) return 0;
  const specs = specsOf(L);
  const n = Math.max(0, Math.floor(i));
  let top = 0;
  for (let k = 0; k < Math.min(n, specs.length); k++) top += specs[k]!.h;
  return top + Math.max(0, n - specs.length) * h;
}

export function sheetOf(l: LayoutLike, y: number): number {
  const L = lay(l);
  const h = SHEET_HEIGHT[L.size];
  if (!Number.isFinite(h)) return 0;
  const specs = specsOf(L);
  let top = 0;
  for (let k = 0; k < specs.length; k++) {
    if (y < top + specs[k]!.h) return k;
    top += specs[k]!.h;
  }
  if (!specs.length) return Math.max(0, Math.floor(y / h));
  return specs.length + Math.max(0, Math.floor((y - top) / h));
}

export function sheetBounds(l: LayoutLike, index: number): SheetBounds {
  const L = lay(l);
  const h = SHEET_HEIGHT[L.size];
  const i = Number.isFinite(h) ? Math.max(0, index) : 0;
  const top = sheetTop(L, i);
  const spec = sheetSpec(L, i);
  if (spec) return { index: i, top, bottom: top + spec.h, ruleTop: top, ...(spec.pdf ? { pdf: spec.pdf } : {}) };
  return { index: i, top, bottom: top + h, ruleTop: top + HEADER_BAND };
}

/** The last rule that fits on a (plain) sheet above its foot band (Infinity on infinite paper). */
export function lastLine(l: LayoutLike, pitch: number, index?: number): number {
  const L = lay(l);
  const h = SHEET_HEIGHT[L.size];
  if (!Number.isFinite(h)) return Infinity;
  const spec = index === undefined ? null : sheetSpec(L, index);
  if (spec) return Math.max(1, Math.floor((spec.h - FOOT_BAND) / pitch));
  return Math.max(1, Math.floor((h - HEADER_BAND - FOOT_BAND) / pitch));
}

/** Which sheet a stroke belongs to: the one its first sample is on. */
export function strokeSheet(l: LayoutLike, raw: readonly RawSample[]): number {
  return raw.length ? sheetOf(l, raw[0]!.y) : 0;
}

/** Sheets to show: at least the declared count (and every PDF page), and every sheet that holds ink. */
export function sheetCount(l: LayoutLike, declared: number, strokes: readonly { raw: readonly RawSample[] }[]): number {
  const L = lay(l);
  if (!Number.isFinite(SHEET_HEIGHT[L.size])) return 1;
  let n = Math.max(1, Math.floor(declared) || 1, specsOf(L).length);
  for (const s of strokes) n = Math.max(n, strokeSheet(L, s.raw) + 1);
  return n;
}

/** Drops empty sheets from the end, keeping at least one and every PDF page (done when a note is opened). */
export function trimSheets(l: LayoutLike, declared: number, strokes: readonly { raw: readonly RawSample[] }[]): number {
  const L = lay(l);
  if (!Number.isFinite(SHEET_HEIGHT[L.size])) return 1;
  let used = 0;
  for (const s of strokes) used = Math.max(used, strokeSheet(L, s.raw) + 1);
  const keep = specsOf(L).length;
  return Math.max(1, keep, Math.min(Math.max(1, Math.floor(declared) || 1), Math.max(used, 1)));
}
