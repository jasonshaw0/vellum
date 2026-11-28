import { AXES_STYLE } from "../doc/axes";
import { LINE_SPACING } from "../engine/constants";
import { DEFAULT_BINDINGS } from "../keys/binding";
import type { EraserItem, LassoItem, PenItem, Settings, ShapeItem, ToolItem, WidthKind, WritingKind } from "./types";

export const WRITING_KINDS: readonly WritingKind[] = ["fountain", "fineliner", "brush", "pencil", "highlighter"];

/** A new pen of each kind: its built-in preset, ink and width. */
export const PEN_DEFAULTS: Record<WritingKind, Omit<PenItem, "id" | "kind">> = {
  fountain: { preset: "builtin:fountain", ink: "blue", mm: 0.6 },
  fineliner: { preset: "builtin:fineliner", ink: "carbon", mm: 0.4 },
  brush: { preset: "builtin:brush", ink: "oxblood", mm: 1 },
  pencil: { preset: "builtin:pencil", ink: "grey", mm: 0.5 },
  highlighter: { preset: "builtin:highlighter", ink: "highlight", mm: 5 },
};
export const ERASER_DEFAULTS: Omit<EraserItem, "id" | "kind"> = { mm: 3, mode: "pixel", backAfter: false };
export const LASSO_DEFAULTS: Omit<LassoItem, "id" | "kind"> = { mode: "free", backAfter: false };
export const SHAPE_DEFAULTS: Omit<ShapeItem, "id" | "kind"> = { shape: "line", ink: "blue", mm: 0.6, fill: "none", snap: true, backAfter: false };

/** The case as it comes: one of each tool (ids are the kinds). */
export const DEFAULT_ITEMS: ToolItem[] = [
  ...WRITING_KINDS.map((k): PenItem => ({ id: k, kind: k, ...PEN_DEFAULTS[k] })),
  { id: "shape", kind: "shape", ...SHAPE_DEFAULTS },
  { id: "eraser", kind: "eraser", ...ERASER_DEFAULTS },
  { id: "lasso", kind: "lasso", ...LASSO_DEFAULTS },
];

/** How many width presets each tool has (Alt+1…). */
export const SIZE_PRESETS = 5;

export const DEFAULT_SIZES: Record<WidthKind, number[]> = {
  shape: [0.4, 0.6, 1, 1.6, 2.4],
  fountain: [0.4, 0.6, 0.8, 1.2, 2],
  fineliner: [0.2, 0.4, 0.6, 1, 1.6],
  brush: [0.6, 1, 1.6, 2.6, 4],
  pencil: [0.4, 0.6, 0.8, 1.2, 2],
  highlighter: [3, 5, 7, 9, 12],
  eraser: [2, 3, 6, 10, 20],
};

export const DEFAULT_SETTINGS: Settings = {
  version: 2,
  paper: { pattern: "ruled", paperColor: "auto", lineColor: "auto", lineStrength: 1, pitch: LINE_SPACING, marginLine: true, size: "a4" },
  writing: { stripLines: 1.6, stripHeight: 0.22, advanceZone: 0.25, advanceStep: 0.6, advanceOnLift: true, stripGuide: false },
  keys: DEFAULT_BINDINGS,
  tools: { items: DEFAULT_ITEMS, active: "fountain", sizes: DEFAULT_SIZES, customInks: [] },
  appearance: { theme: "light", cursor: "dot", uiScale: "auto" },
  axes: { ...AXES_STYLE },
  pdf: { writeOutside: true, margin: "medium" },
};

export const LIMITS = {
  lineStrength: [0.1, 1],
  pitch: [28, 64],
  stripLines: [1.2, 3],
  stripHeight: [0.12, 0.4],
  advanceZone: [0.1, 0.5],
  advanceStep: [0.3, 0.9],
  eraserMm: [1, 20],
  uiScale: [0.75, 2],
} as const;

/** Width ranges per tool, in millimetres (the stroke control's limits and step). */
export const WIDTH_MM: Record<WidthKind, { min: number; max: number; step: number }> = {
  shape: { min: 0.2, max: 6, step: 0.2 },
  fountain: { min: 0.2, max: 3, step: 0.2 },
  fineliner: { min: 0.2, max: 3, step: 0.2 },
  brush: { min: 0.4, max: 6, step: 0.2 },
  pencil: { min: 0.2, max: 3, step: 0.2 },
  highlighter: { min: 2, max: 12, step: 1 },
  eraser: { min: 1, max: 20, step: 1 },
};

export const MAX_CUSTOM_INKS = 8;
/** At most this many tools in the case. */
export const MAX_TOOLS = 16;
