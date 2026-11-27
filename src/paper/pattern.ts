import { MARGIN_INSET, PAGE_WIDTH } from "../engine/constants";
import { FOOT_BAND, type SheetBounds } from "../doc/sheets";
import type { PaperPattern } from "../settings/types";

export interface PaperGeometry {
  rows: number[];
  cols: number[];
  dots: boolean;
  /** x of the double margin rule, or null. */
  marginX: number | null;
}

export interface PaperSpec {
  pattern: PaperPattern;
  pitch: number;
  marginLine: boolean;
}

/**
 * Positions of a sheet's rules (or grid, or dots) and margin inside the visible band
 * [minY, maxY], in page units. Rows start one pitch below the header band and stop above
 * the foot band; grid columns run every pitch across the page.
 */
export function paperGeometry(p: PaperSpec, sheet: SheetBounds, minY: number, maxY: number): PaperGeometry {
  const s = p.pitch;
  const rows: number[] = [];
  const cols: number[] = [];
  if (p.pattern !== "blank" && s > 0) {
    const end = Math.min(maxY, sheet.bottom - FOOT_BAND);
    for (let k = Math.max(1, Math.ceil((minY - sheet.ruleTop) / s)); sheet.ruleTop + k * s <= end; k++) rows.push(sheet.ruleTop + k * s);
    if (p.pattern === "grid" || p.pattern === "dots") {
      for (let k = 1; k * s < PAGE_WIDTH; k++) cols.push(k * s);
    }
  }
  return { rows, cols, dots: p.pattern === "dots", marginX: p.marginLine && p.pattern === "ruled" ? MARGIN_INSET : null };
}
