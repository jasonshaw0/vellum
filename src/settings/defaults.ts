import { LINE_SPACING } from "../engine/constants";
import { DEFAULT_BINDINGS } from "../keys/binding";
import type { Settings } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  paper: { pattern: "ruled", paperColor: "#fffdf7", lineColor: "#b9c7dd", lineStrength: 1, spacing: LINE_SPACING, marginLine: false },
  writing: { stripLines: 1.6, stripHeight: 0.22, advanceZone: 0.25, advanceStep: 0.6, advanceOnLift: true },
  keys: DEFAULT_BINDINGS,
  tools: { pinned: [], known: [], eraserRadius: 4, recentColors: [] },
  appearance: { theme: "dark", tuckDelayMs: 1500, showStatus: true },
};

export const LIMITS = {
  lineStrength: [0.1, 1],
  spacing: [32, 128],
  stripLines: [1.2, 3],
  stripHeight: [0.12, 0.4],
  advanceZone: [0.1, 0.5],
  advanceStep: [0.3, 0.9],
  eraserRadius: [2, 40],
  tuckDelayMs: [0, 5000],
} as const;
