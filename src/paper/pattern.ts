import { PAGE_WIDTH } from "../engine/constants";
import type { PaperSettings } from "../settings/types";

export interface PaperGeometry {
  rows: number[];
  cols: number[];
  dots: boolean;
  marginX: number | null;
}

/** Positions of the paper's rows, columns and margin for the visible band [minY, maxY], in page units. */
export function paperGeometry(p: PaperSettings, minY: number, maxY: number): PaperGeometry {
  const s = p.spacing;
  const rows: number[] = [];
  const cols: number[] = [];
  if (p.pattern !== "blank" && s > 0) {
    for (let k = Math.max(1, Math.ceil(minY / s)); k * s <= maxY; k++) rows.push(k * s);
    if (p.pattern === "grid" || p.pattern === "dots") {
      for (let k = 1; k * s < PAGE_WIDTH; k++) cols.push(k * s);
    }
  }
  return { rows, cols, dots: p.pattern === "dots", marginX: p.marginLine ? 2 * s : null };
}
