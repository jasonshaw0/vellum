import { mmToUnits } from "../engine/constants";
import { LINEAR } from "../engine/pressure";
import type { PenPreset } from "./types";

const NIB = { angle: 40, ratio: 0.25 };
const STAMP = { spacing: 0.3, jitter: 0.15, grain: 0.6 };
/** Out of the box every pen tidies a little on lift and trims hooks (the "Natural" tidy). */
const LIGHT_TIDY = { strength: 0.35, hooks: true, loops: false };

type PenInput = Omit<PenPreset, "builtin" | "nib" | "stamp" | "layer"> & Partial<Pick<PenPreset, "nib" | "stamp" | "layer">>;

function pen(p: PenInput): PenPreset {
  return { builtin: true, nib: NIB, stamp: STAMP, layer: "ink", ...p };
}

/**
 * The built-in pens. The first five back the tool case's writing slots (fountain,
 * fineliner, brush, pencil, highlighter); ballpoint and marker can be put in a slot from
 * Settings › Tools. Sizes are the default widths; a slot overrides width and ink.
 */
export const BUILTINS: readonly PenPreset[] = Object.freeze([
  pen({
    id: "builtin:fountain",
    look: "fountain",
    name: "Fountain",
    renderer: "nib",
    ink: "navy",
    size: mmToUnits(0.6),
    opacity: 1,
    stabiliser: { method: { kind: "gaussian", sigma: 2 }, catchUp: true },
    pressure: { curve: [0.4, 0.2, 0.7, 1], minWidthRatio: 0.4, speedInfluence: 0.2, smoothing: 0.4 },
    taper: { start: 1.4, end: 5.6 },
    cleanup: { ...LIGHT_TIDY },
    nib: { angle: 40, ratio: 0.25 },
  }),
  pen({
    id: "builtin:fineliner",
    look: "fineliner",
    name: "Fineliner",
    renderer: "outline",
    ink: "carbon",
    size: mmToUnits(0.4),
    opacity: 1,
    stabiliser: { method: { kind: "oneEuro", minCutoff: 1.0, beta: 0.02 }, catchUp: true },
    pressure: { curve: LINEAR, minWidthRatio: 0.9, speedInfluence: 0, smoothing: 0.2 },
    taper: { start: 0, end: 0 },
    cleanup: { ...LIGHT_TIDY },
  }),
  pen({
    id: "builtin:brush",
    look: "brush",
    name: "Brush pen",
    renderer: "outline",
    ink: "oxblood",
    size: mmToUnits(1),
    opacity: 1,
    stabiliser: { method: { kind: "spring", mass: 6, drag: 0.5 }, catchUp: true },
    pressure: { curve: [0.6, 0, 0.8, 1], minWidthRatio: 0.05, speedInfluence: 0.4, smoothing: 0.5 },
    taper: { start: 7, end: 17.5 },
    cleanup: { ...LIGHT_TIDY },
  }),
  pen({
    id: "builtin:pencil",
    look: "pencil",
    name: "Pencil",
    renderer: "stamp",
    ink: "grey",
    size: mmToUnits(0.5),
    opacity: 0.85,
    stabiliser: { method: { kind: "oneEuro", minCutoff: 1.5, beta: 0.01 }, catchUp: true },
    pressure: { curve: LINEAR, minWidthRatio: 0.7, speedInfluence: 0, smoothing: 0.3 },
    taper: { start: 0, end: 1.4 },
    cleanup: { ...LIGHT_TIDY },
    stamp: { spacing: 0.3, jitter: 0.15, grain: 0.6 },
  }),
  pen({
    id: "builtin:highlighter",
    look: "highlighter",
    name: "Highlighter",
    renderer: "marker",
    ink: "highlight",
    size: mmToUnits(5),
    opacity: 1,
    stabiliser: { method: { kind: "pulledString", length: 4.2 }, catchUp: true },
    pressure: { curve: LINEAR, minWidthRatio: 1, speedInfluence: 0, smoothing: 0 },
    taper: { start: 0, end: 0 },
    cleanup: { strength: 0.5, hooks: true, loops: false },
    layer: "under",
  }),
  pen({
    id: "builtin:ballpoint",
    look: "ballpoint",
    name: "Ballpoint",
    renderer: "outline",
    ink: "navy",
    size: mmToUnits(0.35),
    opacity: 1,
    stabiliser: { method: { kind: "oneEuro", minCutoff: 1.2, beta: 0.02 }, catchUp: true },
    pressure: { curve: [0.3, 0.4, 0.7, 0.9], minWidthRatio: 0.55, speedInfluence: 0.15, smoothing: 0.3 },
    taper: { start: 2.1, end: 2.8 },
    cleanup: { ...LIGHT_TIDY },
  }),
  pen({
    id: "builtin:marker",
    look: "marker",
    name: "Marker",
    renderer: "marker",
    ink: "vermilion",
    size: mmToUnits(1.2),
    opacity: 0.9,
    stabiliser: { method: { kind: "pulledString", length: 2.1 }, catchUp: true },
    pressure: { curve: LINEAR, minWidthRatio: 1, speedInfluence: 0, smoothing: 0 },
    taper: { start: 0, end: 0 },
    cleanup: { ...LIGHT_TIDY },
  }),
]);
