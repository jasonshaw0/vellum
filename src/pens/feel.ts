// A tool's feel: one plain choice in place of the smoothing and tidy-up settings. It is kept on
// the tool in the case (so it works on built-in pens), and applied over the pen preset when
// the tool writes; the preset's renderer, pressure, ends, nib and grain are left alone.
import type { StabiliserConfig } from "../engine/stabilise";
import type { PenPreset } from "./types";

export type Feel = "exact" | "natural" | "steady" | "neat";

export interface FeelSpec {
  label: string;
  hint: string;
  stabiliser: StabiliserConfig;
  cleanup: PenPreset["cleanup"];
}

export const FEELS: Readonly<Record<Feel, FeelSpec>> = {
  exact: {
    label: "Exact",
    hint: "Ink goes exactly where the pen does.",
    stabiliser: { method: { kind: "none" }, catchUp: true },
    cleanup: { strength: 0, hooks: false, loops: false },
  },
  natural: {
    label: "Natural",
    hint: "A light touch: wobble smoothed, small writing kept.",
    stabiliser: { method: { kind: "oneEuro", minCutoff: 1.2, beta: 0.03 }, catchUp: true },
    cleanup: { strength: 0.35, hooks: true, loops: false },
  },
  steady: {
    label: "Steady",
    hint: "Steadies a shaky hand while you write.",
    stabiliser: { method: { kind: "oneEuro", minCutoff: 0.6, beta: 0.02 }, catchUp: true },
    cleanup: { strength: 0.5, hooks: true, loops: false },
  },
  neat: {
    label: "Neat",
    hint: "Tidies each stroke when you lift: smooth curves, sharp corners, closed loops.",
    stabiliser: { method: { kind: "oneEuro", minCutoff: 0.9, beta: 0.025 }, catchUp: true },
    cleanup: { strength: 0.85, hooks: true, loops: true },
  },
};

export const FEEL_ORDER: readonly Feel[] = ["exact", "natural", "steady", "neat"];

export const isFeel = (v: unknown): v is Feel => typeof v === "string" && Object.hasOwn(FEELS, v);

/** The pen with the feel's smoothing and tidy-up (a copy); without a feel, the pen as it is. */
export function applyFeel(pen: PenPreset, feel?: Feel): PenPreset {
  if (!feel) return pen;
  const f = FEELS[feel];
  return { ...pen, stabiliser: structuredClone(f.stabiliser), cleanup: { ...f.cleanup } };
}
