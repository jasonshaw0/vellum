// The tool case: a list of tools, top to bottom, that can be added to, duplicated,
// removed and reordered (keys 1–9 pick the first nine). Each pen is backed by a pen preset
// (its feel: smoothing, pressure, nib...) and holds its own ink and width; erasers and
// lassos hold their own mode and width.
import { mmToUnits } from "../engine/constants";
import type { InkRef } from "../ink/inks";
import { BUILTINS } from "../pens/builtins";
import { applyFeel, type Feel } from "../pens/feel";
import type { PresetStore } from "../pens/store";
import type { PenPreset } from "../pens/types";
import { ERASER_DEFAULTS, LASSO_DEFAULTS, MAX_CUSTOM_INKS, MAX_TOOLS, PEN_DEFAULTS, SHAPE_DEFAULTS, WIDTH_MM, WRITING_KINDS } from "../settings/defaults";
import type { EraserItem, LassoItem, PenItem, ShapeItem, ToolItem, ToolKind, ToolSettings, WidthKind, WritingKind } from "../settings/types";

/** Kinds in the order the "Add tool" menu lists them. */
export const TOOL_KINDS: readonly ToolKind[] = [...WRITING_KINDS, "shape", "eraser", "lasso"];

export const TOOL_LABELS: Record<ToolKind, string> = {
  fountain: "Fountain",
  fineliner: "Fineliner",
  brush: "Brush pen",
  pencil: "Pencil",
  highlighter: "Highlighter",
  shape: "Shape",
  eraser: "Eraser",
  lasso: "Lasso",
};

export const isWriting = (k: ToolKind): k is WritingKind => (WRITING_KINDS as readonly string[]).includes(k);
export const isPen = (t: ToolItem): t is PenItem => isWriting(t.kind);
export const isShape = (t: ToolItem): t is ShapeItem => t.kind === "shape";
/** Tools with an ink: pens and the shape tool. */
export const hasInk = (t: ToolItem): t is PenItem | ShapeItem => isPen(t) || isShape(t);
export const isEraser = (t: ToolItem): t is EraserItem => t.kind === "eraser";
export const isLasso = (t: ToolItem): t is LassoItem => t.kind === "lasso";

export function itemById(tools: ToolSettings, id: string): ToolItem | undefined {
  return tools.items.find((t) => t.id === id);
}

/** The tool in hand (the first one if the active id is stale). */
export function activeItem(tools: ToolSettings): ToolItem {
  return itemById(tools, tools.active) ?? tools.items[0]!;
}

/** The tool on key `n` (1-based), or null. */
export function nthItem(tools: ToolSettings, n: number): ToolItem | null {
  return tools.items[n - 1] ?? null;
}

export function firstOfKind(tools: ToolSettings, kind: ToolKind): ToolItem | undefined {
  return tools.items.find((t) => t.kind === kind);
}

/** "Fountain", or "Fountain 2" for the second fountain in the case. */
export function itemLabel(tools: ToolSettings, item: ToolItem): string {
  const same = tools.items.filter((t) => t.kind === item.kind);
  const n = same.findIndex((t) => t.id === item.id);
  return same.length > 1 && n > 0 ? `${TOOL_LABELS[item.kind]} ${n + 1}` : TOOL_LABELS[item.kind];
}

/** A fresh tool of a kind, with its defaults. */
export function newItem(kind: ToolKind, id: string): ToolItem {
  if (kind === "eraser") return { id, kind, ...ERASER_DEFAULTS };
  if (kind === "lasso") return { id, kind, ...LASSO_DEFAULTS };
  if (kind === "shape") return { id, kind, ...SHAPE_DEFAULTS };
  return { id, kind, ...PEN_DEFAULTS[kind] };
}

/** The preset a pen uses; a missing one falls back to its kind's built-in. */
export function itemPreset(item: PenItem, store: PresetStore): PenPreset {
  return store.get(item.preset) ?? BUILTINS.find((b) => b.id === PEN_DEFAULTS[item.kind].preset)!;
}

/** The pen a tool writes with: its preset, in the tool's ink and width. */
/** What a pen tool writes with: its preset, feel, ink and width, on the current engine. */
export function effectivePen(item: PenItem, store: PresetStore): PenPreset {
  return { ...applyFeel(structuredClone(itemPreset(item, store)), item.feel), ink: item.ink, size: mmToUnits(item.mm), engine: 2 };
}

/** The width a tool draws or erases with (mm); null for the lasso. */
export function itemWidth(item: ToolItem): number | null {
  return item.kind === "lasso" ? null : item.mm;
}

/** Width kept to the tool's range, rounded to hundredths of a millimetre. */
export function clampWidth(kind: WidthKind, mm: number): number {
  const r = WIDTH_MM[kind];
  const v = Math.min(r.max, Math.max(r.min, mm));
  return Math.round(v * 100) / 100;
}

/** Changes one tool (by id); the others are untouched. */
export function updateItem(tools: ToolSettings, id: string, fn: (t: ToolItem) => ToolItem): ToolSettings {
  return { ...tools, items: tools.items.map((t) => (t.id === id ? fn(t) : t)) };
}

export function setItemWidth(tools: ToolSettings, id: string, mm: number): ToolSettings {
  return updateItem(tools, id, (t) => (t.kind === "lasso" ? t : { ...t, mm: clampWidth(t.kind, mm) }));
}

/** One width step thinner (-1) or thicker (+1). */
export function stepItemWidth(tools: ToolSettings, id: string, dir: 1 | -1): ToolSettings {
  return updateItem(tools, id, (t) => (t.kind === "lasso" ? t : { ...t, mm: clampWidth(t.kind, t.mm + dir * WIDTH_MM[t.kind].step) }));
}

export function setItemInk(tools: ToolSettings, id: string, ink: InkRef): ToolSettings {
  return updateItem(tools, id, (t) => (hasInk(t) ? { ...t, ink } : t));
}

/** Sets a pen tool's feel; undefined goes back to the pen's own. */
export function setItemFeel(tools: ToolSettings, id: string, feel: Feel | undefined): ToolSettings {
  return updateItem(tools, id, (t) => {
    if (!isPen(t)) return t;
    const { feel: _, ...rest } = t;
    return feel ? { ...rest, feel } : rest;
  });
}

export function assignPreset(tools: ToolSettings, id: string, presetId: string): ToolSettings {
  return updateItem(tools, id, (t) => (isPen(t) ? { ...t, preset: presetId } : t));
}

/** Adds a tool of `kind` to the end of the case and puts it in hand. */
export function addItem(tools: ToolSettings, kind: ToolKind, id: string): ToolSettings {
  if (tools.items.length >= MAX_TOOLS) return tools;
  return { ...tools, items: [...tools.items, newItem(kind, id)], active: id };
}

/** A copy of a tool, just below it (and in hand). */
export function duplicateItem(tools: ToolSettings, sourceId: string, id: string): ToolSettings {
  const i = tools.items.findIndex((t) => t.id === sourceId);
  if (i < 0 || tools.items.length >= MAX_TOOLS) return tools;
  const items = [...tools.items];
  items.splice(i + 1, 0, { ...structuredClone(items[i]!), id });
  return { ...tools, items, active: id };
}

/** Takes a tool out of the case (never the last one); the one in hand moves to a neighbour. */
export function removeItem(tools: ToolSettings, id: string): ToolSettings {
  const i = tools.items.findIndex((t) => t.id === id);
  if (i < 0 || tools.items.length <= 1) return tools;
  const items = tools.items.filter((t) => t.id !== id);
  const active = tools.active === id ? items[Math.min(i, items.length - 1)]!.id : tools.active;
  return { ...tools, items, active };
}

/** Moves a tool to position `to` in the case. */
export function moveItem(tools: ToolSettings, id: string, to: number): ToolSettings {
  const i = tools.items.findIndex((t) => t.id === id);
  if (i < 0) return tools;
  const items = [...tools.items];
  const [it] = items.splice(i, 1);
  items.splice(Math.max(0, Math.min(items.length, to)), 0, it!);
  return { ...tools, items };
}

/** Pens whose preset was deleted go back to their kind's built-in. */
export function dropMissingPresets(tools: ToolSettings, store: PresetStore): ToolSettings {
  return {
    ...tools,
    items: tools.items.map((t) => (isPen(t) && !store.get(t.preset) ? { ...t, preset: PEN_DEFAULTS[t.kind].preset } : t)),
  };
}

/** Files a custom colour under the picker's custom inks, newest first. */
export function pushCustomInk(tools: ToolSettings, hex: string): ToolSettings {
  const c = hex.toLowerCase();
  return { ...tools, customInks: [c, ...tools.customInks.filter((x) => x !== c)].slice(0, MAX_CUSTOM_INKS) };
}

/** "Name 2", "Name 3"... the first not already taken. */
export function copyName(base: string, taken: string[]): string {
  let n = 2;
  while (taken.includes(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
