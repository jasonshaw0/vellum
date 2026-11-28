// The calculator pad is ruled: each rule is one line of maths. Strokes belong to the row
// their middle falls in, so a fraction or an integral sign that spills over a rule still
// counts with its line.
import type { Stroke } from "../doc/types";
import type { BBox } from "../engine/types";

/** Height of one row on the pad (CSS pixels). */
export const ROW_PITCH = 76;
/** Space above the first rule. */
export const PAD_TOP = 12;

export function strokeBox(s: Stroke): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const q of s.raw) {
    minX = Math.min(minX, q.x);
    minY = Math.min(minY, q.y);
    maxX = Math.max(maxX, q.x);
    maxY = Math.max(maxY, q.y);
  }
  const r = s.pen.size / 2;
  return { minX: minX - r, minY: minY - r, maxX: maxX + r, maxY: maxY + r };
}

/** The row a stroke belongs to (0 is the first). */
export function rowOf(s: Stroke): number {
  const b = strokeBox(s);
  return Math.max(0, Math.floor(((b.minY + b.maxY) / 2 - PAD_TOP) / ROW_PITCH));
}

/** The rows that have ink, top to bottom, with their strokes. */
export function groupRows(strokes: readonly Stroke[]): { row: number; strokes: Stroke[] }[] {
  const by = new Map<number, Stroke[]>();
  for (const s of strokes) {
    if (!s.raw.length) continue;
    const r = rowOf(s);
    by.set(r, [...(by.get(r) ?? []), s]);
  }
  return [...by.entries()].sort((a, b) => a[0] - b[0]).map(([row, strokes]) => ({ row, strokes }));
}

/** Identifies a row's ink: strokes are never changed in place, so their ids are enough. */
export function rowKey(strokes: readonly Stroke[]): string {
  return strokes.map((s) => s.id).sort().join(",");
}

export function unionBox(strokes: readonly Stroke[]): BBox {
  return strokes.map(strokeBox).reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }));
}
