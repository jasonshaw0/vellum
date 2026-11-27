import type { PaperSize } from "../doc/sheets";
import type { InkRef } from "../ink/inks";
import type { KeyBindings } from "../keys/binding";

export type PaperPattern = "blank" | "ruled" | "grid" | "dots";

export interface PaperSettings {
  pattern: PaperPattern;
  /** "auto" follows the theme (paper token); otherwise a fixed "#rrggbb". */
  paperColor: "auto" | string;
  /** "auto" follows the theme (rule token). */
  lineColor: "auto" | string;
  lineStrength: number;
  /** Rule spacing in page units (40 ≈ 7.5 mm). */
  pitch: number;
  marginLine: boolean;
  /** Paper for new notes. */
  size: PaperSize;
}

export interface WritingSettings {
  stripLines: number;
  stripHeight: number;
  advanceZone: number;
  advanceStep: number;
  advanceOnLift: boolean;
}

/** The five tools that write; eraser and lasso are the sixth and seventh slots. */
export type WritingKind = "fountain" | "fineliner" | "brush" | "pencil" | "highlighter";
export type ToolKind = WritingKind | "eraser" | "lasso";

export type EraserMode = "pixel" | "stroke";
export type LassoMode = "free" | "rect";

export interface SlotSettings {
  /** The pen preset that gives this tool its feel (smoothing, pressure, nib...). */
  preset: string;
  ink: InkRef;
  /** Stroke width in millimetres. */
  mm: number;
}

export interface ToolSettings {
  slots: Record<WritingKind, SlotSettings>;
  /** The tool in hand. */
  active: ToolKind;
  /** Eraser width in millimetres. */
  eraserMm: number;
  /** "pixel" cuts away only the ink under the eraser; "stroke" removes whole strokes it touches. */
  eraserMode: EraserMode;
  /** "free" draws round what to select; "rect" drags a rectangle. */
  lassoMode: LassoMode;
  /** Five widths per tool (mm), picked with Alt+1…5. */
  sizes: Record<WritingKind | "eraser", number[]>;
  /** Custom inks added from the picker, newest first. */
  customInks: string[];
}

export interface AppearanceSettings {
  theme: "dark" | "light";
  /** What marks the pen's position over the page: a small dot (default), a ring, a crosshair, or nothing. */
  cursor: "dot" | "ring" | "crosshair" | "none";
  /** Size of buttons and panels: "auto" follows the window, or a fixed factor. */
  uiScale: "auto" | number;
}

export interface Settings {
  version: 2;
  paper: PaperSettings;
  writing: WritingSettings;
  keys: KeyBindings;
  tools: ToolSettings;
  appearance: AppearanceSettings;
}
