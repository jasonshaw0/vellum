// Which strokes on the calculator pad make one line of maths. The pad has no rules: strokes
// are grouped by how they sit. Strokes whose heights overlap are on the same line; a tall
// sign (∫, Σ, a bracket) takes in the limits and terms beside it; a fraction bar takes in
// what is written above and below it; small marks just above or below (exponents, dots)
// join the ink they sit on. Lines come out top to bottom.
import type { Stroke } from "../doc/types";
import type { BBox } from "../engine/types";

export interface InkLine {
  strokes: Stroke[];
  box: BBox;
  /** Identifies the line's ink: strokes are never changed in place, so their ids are enough. */
  key: string;
}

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

const h = (b: BBox) => Math.max(1, b.maxY - b.minY);
const w = (b: BBox) => Math.max(1, b.maxX - b.minX);
const vOverlap = (a: BBox, b: BBox) => Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
const hGap = (a: BBox, b: BBox) => Math.max(0, Math.max(a.minX, b.minX) - Math.min(a.maxX, b.maxX));
const union = (a: BBox, b: BBox): BBox => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) });

/** A fraction bar (or a long minus): long and flat. */
const isBar = (b: BBox, unit: number) => w(b) > 0.6 * unit && h(b) < 0.25 * w(b);

/** Two strokes belong to the same line? `unit` is about one line of writing (page units). */
function together(a: BBox, b: BBox, unit: number): boolean {
  const ov = vOverlap(a, b);
  // Side by side on the same band (a tall sign spans its limits, so they overlap it fully).
  if (ov >= 0.4 * Math.min(h(a), h(b))) return true;
  const gap = -ov;
  // A fraction bar takes what is just above or below it, within its width.
  for (const [bar, o] of [
    [a, b],
    [b, a],
  ] as const) {
    if (!isBar(bar, unit)) continue;
    const cx = (o.minX + o.maxX) / 2;
    if (cx >= bar.minX - 0.15 * w(bar) && cx <= bar.maxX + 0.15 * w(bar) && gap < 0.9 * unit) return true;
  }
  // A tall sign (∫, Σ, a big bracket) takes limits written just past either end of it.
  for (const [tall, o] of [
    [a, b],
    [b, a],
  ] as const) {
    if (h(tall) > 1.8 * unit && h(o) < h(tall) && gap < 0.6 * unit && hGap(tall, o) < 0.8 * unit) return true;
  }
  // A small mark close above or below (an exponent written high, the dot of an i).
  return gap < 0.25 * unit && hGap(a, b) < 0.4 * unit;
}

/** Groups the pad's ink into lines of maths, top to bottom. Highlighter washes are left out. */
export function groupLines(strokes: readonly Stroke[], unit: number): InkLine[] {
  const ink = strokes.filter((s) => s.raw.length > 0 && s.pen.layer !== "under");
  const boxes = ink.map(strokeBox);
  const parent = ink.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const join = (i: number, j: number) => {
    const a = find(i), b = find(j);
    if (a !== b) parent[b] = a;
  };
  for (let i = 0; i < ink.length; i++) for (let j = i + 1; j < ink.length; j++) if (together(boxes[i]!, boxes[j]!, unit)) join(i, j);

  // Whole groups whose bands overlap most of the way are one line too (∫ … dx, a fraction and its "=").
  let groups = collect();
  for (let changed = true; changed; ) {
    changed = false;
    outer: for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const a = groups[i]!.box, b = groups[j]!.box;
        if (vOverlap(a, b) >= 0.5 * Math.min(h(a), h(b))) {
          join(groups[i]!.members[0]!, groups[j]!.members[0]!);
          groups = collect();
          changed = true;
          break outer;
        }
      }
    }
  }
  return groups
    .map((g) => {
      const strokes = g.members.map((i) => ink[i]!);
      return { strokes, box: g.box, key: strokes.map((s) => s.id).sort().join(",") };
    })
    .sort((a, b) => a.box.minY - b.box.minY);

  function collect() {
    const by = new Map<number, number[]>();
    ink.forEach((_, i) => by.set(find(i), [...(by.get(find(i)) ?? []), i]));
    return [...by.values()].map((members) => ({ members, box: members.map((i) => boxes[i]!).reduce(union) }));
  }
}
