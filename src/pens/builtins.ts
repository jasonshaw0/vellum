import { LINEAR } from "../engine/pressure";
import type { PenPreset } from "./types";

const NIB = { angle: 40, ratio: 0.25 };
const STAMP = { spacing: 0.3, jitter: 0.15, grain: 0.6 };

type PenInput = Omit<PenPreset, "builtin" | "nib" | "stamp" | "blend"> &
  Partial<Pick<PenPreset, "nib" | "stamp" | "blend">>;

function pen(p: PenInput): PenPreset {
  return { builtin: true, nib: NIB, stamp: STAMP, blend: "source-over", ...p };
}

export const BUILTINS: readonly PenPreset[] = Object.freeze([
  pen({
    id: "builtin:ballpoint",
    look: "ballpoint",
    name: "Ballpoint",
    renderer: "outline",
    color: "#1b2a4a",
    size: 2.6,
    opacity: 1,
    stabiliser: {
      method: { kind: "oneEuro", minCutoff: 1.2, beta: 0.02 },
      catchUp: true,
    },
    pressure: {
      curve: [0.3, 0.4, 0.7, 0.9],
      minWidthRatio: 0.55,
      speedInfluence: 0.15,
      smoothing: 0.3,
    },
    taper: { start: 3, end: 4 },
    cleanup: { strength: 0 },
  }),
  pen({
    id: "builtin:fineliner",
    look: "fineliner",
    name: "Fineliner",
    renderer: "outline",
    color: "#111111",
    size: 2.2,
    opacity: 1,
    stabiliser: {
      method: { kind: "oneEuro", minCutoff: 1.0, beta: 0.02 },
      catchUp: true,
    },
    pressure: {
      curve: LINEAR,
      minWidthRatio: 0.9,
      speedInfluence: 0,
      smoothing: 0.2,
    },
    taper: { start: 0, end: 0 },
    cleanup: { strength: 0 },
  }),
  pen({
    id: "builtin:fountain",
    look: "fountain",
    name: "Fountain",
    renderer: "nib",
    color: "#1d3d8f",
    size: 4.5,
    opacity: 1,
    stabiliser: { method: { kind: "gaussian", sigma: 2 }, catchUp: true },
    pressure: {
      curve: [0.4, 0.2, 0.7, 1],
      minWidthRatio: 0.4,
      speedInfluence: 0.2,
      smoothing: 0.4,
    },
    taper: { start: 2, end: 8 },
    cleanup: { strength: 0 },
    nib: { angle: 40, ratio: 0.25 },
  }),
  pen({
    id: "builtin:brush",
    look: "brush",
    name: "Brush pen",
    renderer: "outline",
    color: "#000000",
    size: 8,
    opacity: 1,
    stabiliser: {
      method: { kind: "spring", mass: 6, drag: 0.5 },
      catchUp: true,
    },
    pressure: {
      curve: [0.6, 0, 0.8, 1],
      minWidthRatio: 0.05,
      speedInfluence: 0.4,
      smoothing: 0.5,
    },
    taper: { start: 10, end: 25 },
    cleanup: { strength: 0 },
  }),
  pen({
    id: "builtin:pencil",
    look: "pencil",
    name: "Pencil",
    renderer: "stamp",
    color: "#333333",
    size: 2.4,
    opacity: 0.85,
    stabiliser: {
      method: { kind: "oneEuro", minCutoff: 1.5, beta: 0.01 },
      catchUp: true,
    },
    pressure: {
      curve: LINEAR,
      minWidthRatio: 0.7,
      speedInfluence: 0,
      smoothing: 0.3,
    },
    taper: { start: 0, end: 2 },
    cleanup: { strength: 0 },
    stamp: { spacing: 0.3, jitter: 0.15, grain: 0.6 },
  }),
  pen({
    id: "builtin:marker",
    look: "marker",
    name: "Marker",
    renderer: "marker",
    color: "#e0662a",
    size: 9,
    opacity: 0.9,
    stabiliser: { method: { kind: "pulledString", length: 3 }, catchUp: true },
    pressure: {
      curve: LINEAR,
      minWidthRatio: 1,
      speedInfluence: 0,
      smoothing: 0,
    },
    taper: { start: 0, end: 0 },
    cleanup: { strength: 0 },
  }),
  pen({
    id: "builtin:highlighter",
    look: "highlighter",
    name: "Highlighter",
    renderer: "marker",
    color: "#ffe14d",
    size: 18,
    opacity: 0.45,
    stabiliser: { method: { kind: "pulledString", length: 6 }, catchUp: true },
    pressure: {
      curve: LINEAR,
      minWidthRatio: 1,
      speedInfluence: 0,
      smoothing: 0,
    },
    taper: { start: 0, end: 0 },
    cleanup: { strength: 0.5 },
    blend: "multiply",
  }),
]);
