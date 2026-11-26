import type { RawSample } from "../engine/types";
import type { PenPreset } from "../pens/types";

/** A stroke keeps what the pen reported plus a copy of the pen it was written with. */
export interface Stroke {
  id: string;
  raw: RawSample[];
  pen: PenPreset;
  seed: number;
}

/** One page per day. `date` is the local date as YYYY-MM-DD. */
export interface Page {
  date: string;
  strokes: Stroke[];
}
