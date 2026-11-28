// Inserting and removing vertical space: a guide at a rule, and everything that starts below
// it moved down (or up) by whole lines. On a note of plain ruled sheets the lines run on from
// one sheet to the next ("line space"): a sheet's header and foot bands hold no lines, so
// content pushed past a sheet's last line carries on at the next sheet's first. On PDF notes
// and infinite paper the lines are just the pitch in plain y. Each stroke moves rigidly, by
// the offset its top gets. PDF pages belong to sheets, not strokes: they never move.
import { lastLine, sheetBounds, sheetOf, SHEET_HEIGHT, type SheetLayout } from "./sheets";
import { IDENTITY, transformStrokes } from "./transform";
import type { Stroke } from "./types";

export type SpaceMode = "line" | "plain";

export interface SpaceGrid {
  layout: SheetLayout;
  pitch: number;
  mode: SpaceMode;
  /** Line space: the length of one sheet's lines (rule 0 to its last rule). */
  band: number;
}

/** A space drag from one guide: what moves, and how far up it may go. */
export interface SpacePlan {
  guide: number;
  /** The strokes that start below the guide. */
  movers: Stroke[];
  /** Most lines that can be removed (≤ 0): the content below stops at the content above. */
  minLines: number;
}

/** A top within this share of a line above a rule still counts as on the row below it (ascenders). */
const ASCENDER = 0.25;
const EPS = 1e-6;

export function spaceGrid(layout: SheetLayout, pitch: number): SpaceGrid {
  const finite = Number.isFinite(SHEET_HEIGHT[layout.size]);
  const line = finite && !layout.specs?.length;
  return { layout, pitch, mode: line ? "line" : "plain", band: line ? lastLine(layout, pitch) * pitch : Infinity };
}

/** The rule nearest y (on y's sheet): where the guide goes. In line space, between rule 0 and the last rule. */
export function guideAt(g: SpaceGrid, y: number): number {
  const b = sheetBounds(g.layout, sheetOf(g.layout, y));
  const most = g.mode === "line" ? g.band / g.pitch : Number.isFinite(b.bottom) ? Math.floor((b.bottom - b.ruleTop) / g.pitch + EPS) : Infinity;
  const n = Math.min(most, Math.max(0, Math.round((y - b.ruleTop) / g.pitch)));
  return b.ruleTop + n * g.pitch;
}

/** A drag of dy page units, in whole lines. */
export function snapLines(g: SpaceGrid, dy: number): number {
  return Math.round(dy / g.pitch) || 0;
}

/**
 * Where a point is in line space: `u` along the lines; a point in a header band sits at its
 * sheet's rule 0 and one in a foot band at its last rule, `r` away from it.
 */
function toLine(g: SpaceGrid, y: number): { u: number; r: number; end: boolean } {
  const i = sheetOf(g.layout, y);
  const off = y - sheetBounds(g.layout, i).ruleTop;
  if (off < 0) return { u: i * g.band, r: off, end: false };
  if (off >= g.band) return { u: (i + 1) * g.band, r: off - g.band, end: true };
  return { u: i * g.band + off, r: 0, end: false };
}

/** The y at `u` in line space; at a sheet's end, `end` picks its last rule over the next sheet's rule 0. */
function fromLine(g: SpaceGrid, u: number, end: boolean): number {
  const q = u / g.band;
  const j = Math.max(0, end ? Math.ceil(q - EPS) - 1 : Math.floor(q + EPS));
  return sheetBounds(g.layout, j).ruleTop + u - j * g.band;
}

/** Where a stroke whose top is at y goes when `lines` lines are inserted (negative: removed) above it. */
export function shiftTop(g: SpaceGrid, y: number, lines: number): number {
  const d = lines * g.pitch;
  if (g.mode === "plain" || !lines) return y + d;
  const p = toLine(g, y);
  return fromLine(g, Math.max(0, p.u + d), p.end) + p.r;
}

/** Position along the lines (line space), or plain y. */
const along = (g: SpaceGrid, y: number) => (g.mode === "line" ? toLine(g, y).u : y);

const topOf = (s: Stroke) => s.raw.reduce((m, q) => Math.min(m, q.y), Infinity);
const bottomOf = (s: Stroke) => s.raw.reduce((m, q) => Math.max(m, q.y), -Infinity);

/**
 * The strokes below a guide, and how much space can be taken out above them: content below
 * may rise until its top row is the one beneath the rule the content above ends nearest
 * (written lines may share the row descenders hang into), and never above the first line
 * (or the top of the note).
 */
export function planSpace(g: SpaceGrid, strokes: readonly Stroke[], guide: number): SpacePlan {
  const movers: Stroke[] = [];
  let low = -Infinity;
  for (const s of strokes) {
    if (!s.raw.length) continue;
    if (topOf(s) >= guide - EPS) movers.push(s);
    else low = Math.max(low, bottomOf(s));
  }
  if (!movers.length) return { guide, movers, minLines: 0 };
  // Rows counted from the guide (it sits on a rule), along the lines.
  const g0 = along(g, guide);
  const row = (y: number) => (along(g, y) - g0) / g.pitch;
  const limit = Number.isFinite(low) ? Math.round(row(low)) : -Infinity;
  const tops = movers.map(topOf);
  const fits = (k: number) =>
    tops.every((t) => {
      const y = shiftTop(g, t, k);
      if (g.mode === "line" ? toLine(g, t).u + k * g.pitch < -EPS : y < -EPS) return false;
      return Math.floor(row(y) + ASCENDER + EPS) >= limit;
    });
  // Start from where whole-line shifts would stop, then settle on the edge by checking.
  const first = Math.min(...tops.map((t) => (g.mode === "line" ? toLine(g, t).u : t)));
  let k = Math.min(0, Number.isFinite(limit) ? Math.max(...tops.map((t) => limit - Math.floor(row(t) + ASCENDER + EPS))) : -Math.floor(first / g.pitch + EPS));
  if (fits(k)) while (fits(k - 1)) k--;
  else while (k < 0 && !fits(k)) k++;
  return { guide, movers, minLines: k };
}

/** Each mover and how far it goes for `lines` (clamped to what can be removed). Empty when nothing moves. */
export function spaceMoves(g: SpaceGrid, plan: SpacePlan, lines: number): { stroke: Stroke; dy: number }[] {
  const k = Math.max(plan.minLines, Math.round(lines));
  if (!k) return [];
  return plan.movers.map((stroke) => {
    const t = topOf(stroke);
    return { stroke, dy: shiftTop(g, t, k) - t };
  });
}

/** The moved strokes (same ids), for one `PageDoc.edit`. */
export function applySpace(moves: readonly { stroke: Stroke; dy: number }[]): Stroke[] {
  return moves.map(({ stroke, dy }) => transformStrokes([stroke], { ...IDENTITY, dy })[0]!);
}

/** The lowest point of some strokes (to grow the note to the sheet it reaches). */
export function lowestY(strokes: readonly Stroke[]): number {
  return strokes.reduce((m, s) => Math.max(m, bottomOf(s)), -Infinity);
}
