// Vellum's own clipboard: copies of strokes (ink, shapes, images) and the bytes of the image
// files they use, so they can be pasted into this note or another one. It lives as long as
// the app does; the system clipboard only gets a marker (so a picture copied elsewhere
// afterwards wins a paste, see the paste handler).
import type { BBox, Vec } from "../engine/types";
import { IDENTITY, transformStrokes } from "./transform";
import type { Stroke } from "./types";

export interface Clip {
  id: string;
  strokes: Stroke[];
  /** Image files the strokes use, by name. */
  assets: Map<string, Uint8Array>;
  box: BBox;
  /** The note it was copied from (a paste there is nudged; elsewhere it is centred in view). */
  fromNote: string;
}

let current: Clip | null = null;

export const clipboard = {
  get current(): Clip | null {
    return current;
  },
  set(c: Clip | null): void {
    current = c;
  },
};

/** Bounds of the strokes' samples. */
export function clipBox(strokes: readonly Stroke[]): BBox {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) {
    for (const q of s.raw) {
      minX = Math.min(minX, q.x);
      minY = Math.min(minY, q.y);
      maxX = Math.max(maxX, q.x);
      maxY = Math.max(maxY, q.y);
    }
  }
  return { minX, minY, maxX, maxY };
}

/** Copies of the clip's strokes with new ids: centred on `at`, or nudged by `offset`. */
export function pasteStrokes(c: Clip, at: Vec | null, offset: number): Stroke[] {
  const dx = at ? at.x - (c.box.minX + c.box.maxX) / 2 : offset;
  const dy = at ? at.y - (c.box.minY + c.box.maxY) / 2 : offset;
  return transformStrokes(c.strokes, { ...IDENTITY, dx, dy }).map((s) => ({ ...s, id: crypto.randomUUID() }));
}
