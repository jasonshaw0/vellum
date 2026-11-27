// The tool case: seven slots, always in the same order, picked with keys 1–7.
// Each writing slot is backed by a pen preset (its feel: smoothing, pressure, nib...);
// the slot itself holds the ink and the width, which the case changes directly.
import { mmToUnits } from "../engine/constants";
import type { InkRef } from "../ink/inks";
import { BUILTINS } from "../pens/builtins";
import type { PresetStore } from "../pens/store";
import type { PenPreset } from "../pens/types";
import { DEFAULT_SLOTS, MAX_CUSTOM_INKS, WIDTH_MM, WRITING_KINDS } from "../settings/defaults";
import type { ToolKind, ToolSettings, WritingKind } from "../settings/types";

export const SLOT_ORDER: readonly ToolKind[] = [...WRITING_KINDS, "eraser", "lasso"];

export const TOOL_LABELS: Record<ToolKind, string> = {
  fountain: "Fountain",
  fineliner: "Fineliner",
  brush: "Brush pen",
  pencil: "Pencil",
  highlighter: "Highlighter",
  eraser: "Eraser",
  lasso: "Lasso",
};

export const isWriting = (k: ToolKind): k is WritingKind => (WRITING_KINDS as readonly string[]).includes(k);

/** The tool in slot `n` (1-based), or null. */
export function slotKind(n: number): ToolKind | null {
  return SLOT_ORDER[n - 1] ?? null;
}

/** The preset a slot uses; a missing one falls back to the slot's built-in. */
export function slotPreset(kind: WritingKind, tools: ToolSettings, store: PresetStore): PenPreset {
  return store.get(tools.slots[kind].preset) ?? BUILTINS.find((b) => b.id === DEFAULT_SLOTS[kind].preset)!;
}

/** The pen a slot writes with: its preset, in the slot's ink and width. */
export function effectivePen(kind: WritingKind, tools: ToolSettings, store: PresetStore): PenPreset {
  const slot = tools.slots[kind];
  return { ...structuredClone(slotPreset(kind, tools, store)), ink: slot.ink, size: mmToUnits(slot.mm) };
}

export function slotWidth(kind: WritingKind | "eraser", tools: ToolSettings): number {
  return kind === "eraser" ? tools.eraserMm : tools.slots[kind].mm;
}

/** Width kept to the tool's range, rounded to hundredths of a millimetre. */
export function clampWidth(kind: WritingKind | "eraser", mm: number): number {
  const r = WIDTH_MM[kind];
  const v = Math.min(r.max, Math.max(r.min, mm));
  return Math.round(v * 100) / 100;
}

export function setSlotWidth(tools: ToolSettings, kind: WritingKind | "eraser", mm: number): ToolSettings {
  const v = clampWidth(kind, mm);
  if (kind === "eraser") return { ...tools, eraserMm: v };
  return { ...tools, slots: { ...tools.slots, [kind]: { ...tools.slots[kind], mm: v } } };
}

/** One width step thinner (-1) or thicker (+1). */
export function stepSlotWidth(tools: ToolSettings, kind: WritingKind | "eraser", dir: 1 | -1): ToolSettings {
  return setSlotWidth(tools, kind, slotWidth(kind, tools) + dir * WIDTH_MM[kind].step);
}

export function setSlotInk(tools: ToolSettings, kind: WritingKind, ink: InkRef): ToolSettings {
  return { ...tools, slots: { ...tools.slots, [kind]: { ...tools.slots[kind], ink } } };
}

export function assignPreset(tools: ToolSettings, kind: WritingKind, presetId: string): ToolSettings {
  return { ...tools, slots: { ...tools.slots, [kind]: { ...tools.slots[kind], preset: presetId } } };
}

/** Slots whose preset was deleted go back to their built-in. */
export function dropMissingPresets(tools: ToolSettings, store: PresetStore): ToolSettings {
  let t = tools;
  for (const k of WRITING_KINDS) if (!store.get(t.slots[k].preset)) t = assignPreset(t, k, DEFAULT_SLOTS[k].preset);
  return t;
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
