import type { Feel } from "../pens/feel";
import type { AxesStyle } from "../doc/axes";
import type { ShapeFill, ShapeKind } from "../doc/shapes";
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
  /** A dashed line at x-height across the strip. */
  stripGuide: boolean;
}

/** The five tools that write; eraser and lasso are the sixth and seventh slots. */
export type WritingKind = "fountain" | "fineliner" | "brush" | "pencil" | "highlighter";
export type ToolKind = WritingKind | "shape" | "eraser" | "lasso";
/** Tools that have a width. */
export type WidthKind = WritingKind | "shape" | "eraser";

export type EraserMode = "pixel" | "stroke";
export type LassoMode = "free" | "rect";

/** A pen in the case: the preset that gives it its feel, and its ink and width. */
export interface PenItem {
  id: string;
  kind: WritingKind;
  /** The pen preset (smoothing, pressure, nib...). */
  preset: string;
  ink: InkRef;
  /** Stroke width in millimetres. */
  mm: number;
  /** Overrides the preset's smoothing and tidy-up (pens/feel.ts); absent: the pen's own. */
  feel?: Feel;
}

/** The shape tool: lines, arrows, rectangles and ellipses in its own ink and width. */
export interface ShapeItem {
  id: string;
  kind: "shape";
  shape: ShapeKind;
  ink: InkRef;
  mm: number;
  fill: ShapeFill;
  /** Angles lock every 15° when close; ends snap to nearby ink. */
  snap: boolean;
  /** Back to the last pen after one shape. */
  backAfter: boolean;
}

export interface EraserItem {
  id: string;
  kind: "eraser";
  mm: number;
  /** "pixel" cuts away only the ink under it; "stroke" removes whole strokes it touches. */
  mode: EraserMode;
  /** Back to the last pen after each erase. */
  backAfter: boolean;
}

export interface LassoItem {
  id: string;
  kind: "lasso";
  /** "free" draws round what to select; "rect" drags a rectangle. */
  mode: LassoMode;
  /** Back to the last pen once the selection is moved, deleted or redrawn. */
  backAfter: boolean;
}

/** One tool in the case. A kind can appear any number of times (two fountains in two inks...). */
export type ToolItem = PenItem | ShapeItem | EraserItem | LassoItem;

export interface ToolSettings {
  /** The case, top to bottom (keys 1–9 pick the first nine). Never empty. */
  items: ToolItem[];
  /** The id of the tool in hand. */
  active: string;
  /** Five widths per kind of tool (mm), picked with Alt+1…5. */
  sizes: Record<WidthKind, number[]>;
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

export type PdfMargin = "small" | "medium" | "large";

/** How new PDF imports are laid out (a note keeps the layout it was imported with). */
export interface PdfSettings {
  /** Paper beside each page to write on: right of landscape pages, below portrait ones. */
  writeOutside: boolean;
  margin: PdfMargin;
}

export interface Settings {
  version: 2;
  paper: PaperSettings;
  writing: WritingSettings;
  keys: KeyBindings;
  tools: ToolSettings;
  appearance: AppearanceSettings;
  /** How new axes (the shape tool) look: tick interval, grid, marks, numbers, arrowheads. Axes already drawn keep their own. */
  axes: AxesStyle;
  pdf: PdfSettings;
}
