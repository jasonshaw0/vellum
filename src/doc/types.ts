import type { RawSample } from "../engine/types";
import type { PenPreset } from "../pens/types";

/** A stroke keeps what the pen reported plus a copy of the pen it was written with. */
export interface Stroke {
  id: string;
  raw: RawSample[];
  pen: PenPreset;
  seed: number;
}

/** A page of a course. `id` is also its file name. */
export interface Page {
  id: string;
  strokes: Stroke[];
}
