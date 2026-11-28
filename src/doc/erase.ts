// The pixel eraser: cuts the part of a stroke under the eraser out of it, leaving the
// pieces either side as strokes of their own.
//
// A stroke is drawn from its raw samples through the pen's stabiliser and tidy-up, so a
// piece re-run through them would not land exactly where its part of the stroke was. The
// pieces therefore keep the samples as they were after that step ("settled") and a copy of
// the pen with both switched off; a cut end loses its taper, an original end keeps it.
import { steadied } from "../engine/pipeline";
import type { RawSample, Vec } from "../engine/types";
import { distanceToSegment } from "../engine/vec";
import type { PenPreset } from "../pens/types";
import type { Stroke } from "./types";

function pathDistance(p: Vec, path: Vec[]): number {
  if (path.length === 1) return Math.hypot(p.x - path[0]!.x, p.y - path[0]!.y);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, distanceToSegment(p, path[i - 1]!, path[i]!));
  return best;
}

/** Distance from segment ab to the path (sampled finely enough for the eraser's reach). */
function segmentNear(a: Vec, b: Vec, path: Vec[], reach: number): boolean {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(len / Math.max(0.5, reach / 2)));
  for (let i = 0; i <= n; i++) if (pathDistance(lerp(a, b, i / n), path) <= reach) return true;
  return false;
}

function lerp<T extends Vec>(a: T, b: T, f: number): T {
  const out = { ...a, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  if ("p" in a && "p" in b) Object.assign(out, { p: (a as unknown as RawSample).p + ((b as unknown as RawSample).p - (a as unknown as RawSample).p) * f });
  if ("t" in a && "t" in b) Object.assign(out, { t: (a as unknown as RawSample).t + ((b as unknown as RawSample).t - (a as unknown as RawSample).t) * f });
  return out;
}

const isSettled = (pen: PenPreset) => pen.stabiliser.method.kind === "none" && !pen.stabiliser.catchUp && pen.cleanup.strength === 0 && !(pen.engine === 2 && pen.cleanup.hooks);

/** The samples as the stroke draws them (after stabiliser and tidy-up), and a pen that leaves them be. */
export function settle(s: Stroke): { raw: RawSample[]; pen: PenPreset } {
  if (isSettled(s.pen)) return { raw: s.raw, pen: s.pen };
  const raw = steadied(s.raw, s.pen, { final: true, hand: s.hand });
  return { raw, pen: { ...s.pen, stabiliser: { method: { kind: "none" }, catchUp: false }, cleanup: { strength: 0 } } };
}

/**
 * Erases what lies within `radius` of the eraser path from one stroke. Null when the stroke
 * is untouched; otherwise the pieces left (none when it is erased whole). New pieces get
 * ids from `newId`.
 */
export function eraseStroke(s: Stroke, path: Vec[], radius: number, newId: () => string): Stroke[] | null {
  if (path.length === 0 || s.raw.length === 0) return null;
  // The eraser takes ink it overlaps: the centreline within its radius plus some of the width.
  const reach = radius + s.pen.size / 4;
  const { raw, pen } = settle(s);

  // Denser samples where the eraser passes, so a cut lands where it crossed.
  const step = Math.max(0.5, reach / 3);
  const dense: RawSample[] = [raw[0]!];
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1]!, b = raw[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > step && segmentNear(a, b, path, reach + step)) {
      const n = Math.ceil(len / step);
      for (let j = 1; j < n; j++) dense.push(lerp(a, b, j / n));
    }
    dense.push(b);
  }

  const gone = dense.map((p) => pathDistance(p, path) <= reach);
  if (!gone.some(Boolean)) return null;

  // Where a kept sample meets an erased one, the cut is at the eraser's edge between them.
  const edge = (keep: RawSample, lost: RawSample): RawSample => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2;
      if (pathDistance(lerp(keep, lost, mid), path) <= reach) hi = mid;
      else lo = mid;
    }
    return lerp(keep, lost, lo);
  };

  const pieces: Stroke[] = [];
  let run: RawSample[] = [];
  let runStart = 0;
  const minLength = Math.max(1, pen.size / 2);
  const flush = (end: number) => {
    if (run.length >= 2) {
      let len = 0;
      for (let i = 1; i < run.length; i++) len += Math.hypot(run[i]!.x - run[i - 1]!.x, run[i]!.y - run[i - 1]!.y);
      if (len >= minLength) {
        const cutStart = runStart > 0, cutEnd = end < dense.length - 1;
        pieces.push({
          id: newId(),
          raw: run,
          seed: s.seed,
          ...(s.hand ? { hand: s.hand } : {}),
          pen: { ...pen, taper: { start: cutStart ? 0 : pen.taper.start, end: cutEnd ? 0 : pen.taper.end } },
        });
      }
    }
    run = [];
  };
  for (let i = 0; i < dense.length; i++) {
    if (gone[i]) {
      if (run.length) {
        run.push(edge(dense[i - 1]!, dense[i]!));
        flush(i);
      }
      continue;
    }
    if (!run.length) {
      runStart = i;
      if (i > 0) run.push(edge(dense[i]!, dense[i - 1]!));
    }
    run.push(dense[i]!);
  }
  if (run.length) flush(dense.length - 1);
  return pieces;
}
