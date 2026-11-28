import type { TaperConfig } from "../engine/geometry";
import type { PressureConfig } from "../engine/pressure";
import type { StabiliserConfig } from "../engine/stabilise";
import type { InkRef } from "../ink/inks";
import type { PenLook } from "./look";

export type RendererKind = "outline" | "nib" | "stamp" | "marker";

export interface PenPreset {
  id: string;
  name: string;
  builtin: boolean;
  renderer: RendererKind;
  /** A named ink or a custom "#rrggbb". */
  ink: InkRef;
  /** Nominal stroke width in page units. */
  size: number;
  /** 0..1 */
  opacity: number;
  stabiliser: StabiliserConfig;
  pressure: PressureConfig;
  taper: TaperConfig;
  /**
   * Tidy-up applied when the pen lifts: strength 0..1; `hooks` trims the little hooks where the
   * pen lands and lifts; `loops` closes loops that nearly meet. Absent switches are off.
   */
  cleanup: { strength: number; hooks?: boolean; loops?: boolean };
  /**
   * 2 on pens that wrote strokes from the engine-2 era: zoom-aware smoothing and the new tidy
   * (tidy.ts). Absent on older stroke snapshots, which keep drawing as they always did.
   */
  engine?: 2;
  /** Fountain nib: angle in degrees, ratio = thinnest/thickest 0.05..1. Used by 'nib'. */
  nib: { angle: number; ratio: number };
  /** Pencil: spacing × width between stamps, jitter 0..1, grain 0..1. Used by 'stamp'. */
  stamp: { spacing: number; jitter: number; grain: number };
  /** "under" strokes (highlighter) are painted beneath every ink stroke as a flat wash. */
  layer: "ink" | "under";
  /** Cartoon shown in the tool tray; derived from the renderer when absent. */
  look?: PenLook;
}
