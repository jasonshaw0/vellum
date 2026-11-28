// Cartesian axes: a shape (kind "axes") whose box is the plot area, with its own x and y
// ranges. Resizing the box keeps the ranges, so the axes stay true: ticks and labels follow
// the box, while label text and arrowheads keep one size in page units, so they stay
// readable however large or small the box is. Everything here is pure (no canvas).
import type { BBox, Vec } from "../engine/types";
import { distanceToSegment } from "../engine/vec";
import type { Shape } from "./shapes";

export type AxesTick = "auto" | { x: number; y: number };
export type AxesGrid = "none" | "major" | "minor";

/** How axes look, apart from their ranges (also the defaults for new axes in Settings). */
export interface AxesStyle {
  /** "auto": nice steps (1, 2 or 5 × 10ⁿ) to suit the box; or a fixed interval per axis. */
  tick: AxesTick;
  grid: AxesGrid;
  /** Tick marks across the axes. */
  marks: boolean;
  /** Tick numbers. */
  numbers: boolean;
  /** Arrowheads at the positive ends. */
  arrows: boolean;
}

export interface Axes extends AxesStyle {
  /** The values at the box's left and right edges. */
  x: [number, number];
  /** The values at the box's bottom and top edges. */
  y: [number, number];
}

export const AXES_STYLE: AxesStyle = Object.freeze({ tick: "auto", grid: "none", marks: true, numbers: true, arrows: true }) as AxesStyle;
const RANGE: [number, number] = [-5, 5];

/** Label size, page units (constant: it does not grow with the box). */
export const AXES_FONT = 13;
/** Arrowhead length, page units (constant). */
export const AXES_ARROW = 13;
/** New axes need a box at least this wide and tall (page units). */
export const MIN_AXES = 24;
/** Half a tick mark, page units. */
export const AXES_TICK = 5;
/** Auto ticks are at least this far apart on the page (room for a label). */
const MIN_GAP = { x: 36, y: 24 };
/** Never more ticks per axis than this (a fixed interval finer than that falls back to auto). */
const MAX_TICKS = 200;
const AUTO_TICKS = 10;
/** Minor grid lines closer than this are left out. */
const MIN_MINOR_GAP = 6;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function parseRange(v: unknown): [number, number] {
  return Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1]) && v[0] < v[1] ? [v[0], v[1]] : [...RANGE];
}

export function parseTick(v: unknown): AxesTick {
  return isObj(v) && finite(v.x) && finite(v.y) && v.x > 0 && v.y > 0 ? { x: v.x, y: v.y } : "auto";
}

/** Axes' style read from a file (settings or a note); anything wrong takes the default. */
export function parseAxesStyle(v: unknown): AxesStyle {
  const o = isObj(v) ? v : {};
  const bool = (x: unknown, d: boolean) => (typeof x === "boolean" ? x : d);
  return {
    tick: parseTick(o.tick),
    grid: o.grid === "major" || o.grid === "minor" ? o.grid : "none",
    marks: bool(o.marks, AXES_STYLE.marks),
    numbers: bool(o.numbers, AXES_STYLE.numbers),
    arrows: bool(o.arrows, AXES_STYLE.arrows),
  };
}

/** Axes read from a note; anything wrong takes the default. */
export function parseAxes(v: unknown): Axes {
  const o = isObj(v) ? v : {};
  return { x: parseRange(o.x), y: parseRange(o.y), ...parseAxesStyle(o) };
}

/**
 * New axes drawn in the box a–b: the style from Settings, x from −5 to 5 and y to match, so
 * a unit is about as long on both axes.
 */
export function newAxes(style: AxesStyle, a: Vec, b: Vec): Axes {
  const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
  const k = Math.max(1, Math.round((RANGE[1] * h) / Math.max(w, 1e-9)));
  return { x: [...RANGE], y: [-k, k], ...style, tick: style.tick === "auto" ? "auto" : { ...style.tick } };
}

/** A shape's axes (the defaults when it has none). */
export const axesOf = (s: Shape): Axes => s.axes ?? parseAxes(undefined);

/** The smallest of 1, 2 or 5 × 10ⁿ that splits `span` into at most `maxTicks` steps. */
export function niceStep(span: number, maxTicks: number): number {
  const n = Math.max(1, Math.floor(maxTicks));
  const raw = span / n;
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5, 10]) if (m * mag >= raw * (1 - 1e-9)) return clean(m * mag);
  return clean(10 * mag);
}

/** Drops floating-point dust (0.30000000000000004 → 0.3). */
const clean = (v: number) => Number(v.toPrecision(12));

/** The multiples of `step` from `min` to `max`. */
export function axesTicks(min: number, max: number, step: number): number[] {
  if (!(step > 0)) return [];
  const eps = 1e-9;
  const from = Math.ceil(min / step - eps), to = Math.floor(max / step + eps);
  if (to - from > MAX_TICKS) return [];
  const out: number[] = [];
  for (let k = from; k <= to; k++) out.push(clean(k * step));
  return out;
}

/** How many decimals a step needs (0.25 → 2). */
function decimals(step: number): number {
  for (let d = 0; d <= 8; d++) {
    const v = step * 10 ** d;
    if (Math.abs(v - Math.round(v)) < 1e-6 * Math.max(1, v)) return d;
  }
  return 8;
}

/** A tick's label: as many decimals as the step has, and a real minus sign. */
export function formatTick(v: number, step: number): string {
  const t = clean(v).toFixed(decimals(step));
  return Number(t) === 0 ? "0" : t.replace("-", "−");
}

const boxOf = (s: Shape) => ({ x0: Math.min(s.a.x, s.b.x), y0: Math.min(s.a.y, s.b.y), x1: Math.max(s.a.x, s.b.x), y1: Math.max(s.a.y, s.b.y) });

/** Page ↔ value for the axes: the box is the ranges, y going up. For plotting (later). */
export function axesMap(s: Shape): { toPage(v: Vec): Vec; toValue(p: Vec): Vec } {
  const { x0, y0, x1, y1 } = boxOf(s);
  const ax = axesOf(s);
  const [xa, xb] = ax.x, [ya, yb] = ax.y;
  const w = x1 - x0 || 1e-9, h = y1 - y0 || 1e-9;
  return {
    toPage: (v) => ({ x: x0 + ((v.x - xa) / (xb - xa)) * w, y: y1 - ((v.y - ya) / (yb - ya)) * h }),
    toValue: (p) => ({ x: xa + ((p.x - x0) / w) * (xb - xa), y: ya + ((y1 - p.y) / h) * (yb - ya) }),
  };
}

export interface AxesLine {
  pts: Vec[];
  /** axis and arrow lines in the ink; tick marks; grid lines lighter, minor ones lighter still. */
  kind: "axis" | "arrow" | "tick" | "grid" | "minor";
}
export interface AxesText {
  at: Vec;
  text: string;
  align: "left" | "center" | "right";
  baseline: "top" | "middle" | "bottom";
  /** Font size, page units. */
  size: number;
}

/** The step for one axis: the fixed interval, unless that would be far too many ticks. */
function stepFor(ax: Axes, which: "x" | "y", length: number): { step: number; labelEvery: number } {
  const [lo, hi] = ax[which];
  const span = hi - lo;
  const gap = MIN_GAP[which];
  if (ax.tick !== "auto") {
    const step = ax.tick[which];
    if (span / step <= MAX_TICKS) {
      // A fine fixed interval keeps its marks; its numbers thin out so they don't overlap.
      const onPage = (step / span) * length;
      return { step, labelEvery: Math.max(1, Math.ceil(gap / Math.max(onPage, 1e-9))) };
    }
  }
  return { step: niceStep(span, Math.min(AUTO_TICKS, Math.floor(length / gap))), labelEvery: 1 };
}

/** The tick intervals the axes use now (what "Fixed" starts from when switched from auto). */
export function axesSteps(s: Shape): { x: number; y: number } {
  const ax = axesOf(s);
  const { x0, y0, x1, y1 } = boxOf(s);
  return { x: stepFor(ax, "x", x1 - x0).step, y: stepFor(ax, "y", y1 - y0).step };
}

/** Minor grid divisions of a step: quarters of a 2, fifths of a 1 or a 5. */
function minorOf(step: number): number {
  const m = step / 10 ** Math.floor(Math.log10(step));
  return Math.abs(m - 2) < 1e-6 ? 4 : 5;
}

/**
 * What the axes draw, in page units: lines (axes, arrowheads, ticks, grid) and labels.
 * `size` is the line width (thick lines get longer ticks and arrowheads; the box never
 * changes those).
 */
export function axesGeometry(s: Shape, size: number): { lines: AxesLine[]; texts: AxesText[] } {
  const ax = axesOf(s);
  const { x0, y0, x1, y1 } = boxOf(s);
  const m = axesMap(s);
  const w = x1 - x0, h = y1 - y0;
  const lines: AxesLine[] = [];
  const texts: AxesText[] = [];
  const [xa, xb] = ax.x, [ya, yb] = ax.y;
  // Where they cross: at 0 when it's in range, else at the nearest edge.
  const zeroX = xa <= 0 && 0 <= xb, zeroY = ya <= 0 && 0 <= yb;
  const axisX = zeroX ? m.toPage({ x: 0, y: 0 }).x : xa > 0 ? x0 : x1;
  const axisY = zeroY ? m.toPage({ x: 0, y: 0 }).y : ya > 0 ? y1 : y0;
  const sx = stepFor(ax, "x", w), sy = stepFor(ax, "y", h);
  const xt = axesTicks(xa, xb, sx.step), yt = axesTicks(ya, yb, sy.step);
  const px = (v: number) => m.toPage({ x: v, y: 0 }).x;
  const py = (v: number) => m.toPage({ x: 0, y: v }).y;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;

  if (ax.grid === "minor") {
    for (const [ticks, step, lo, hi, major, line] of [
      [xt, sx.step, xa, xb, px, (p: number): Vec[] => [{ x: p, y: y0 }, { x: p, y: y1 }]],
      [yt, sy.step, ya, yb, py, (p: number): Vec[] => [{ x: x0, y: p }, { x: x1, y: p }]],
    ] as const) {
      const sub = step / minorOf(step);
      const onPage = Math.abs(major(sub) - major(0));
      if (onPage < MIN_MINOR_GAP) continue;
      const onMajor = new Set(ticks.map((t) => Math.round(t / sub)));
      for (const v of axesTicks(lo, hi, sub)) if (!onMajor.has(Math.round(v / sub))) lines.push({ kind: "minor", pts: line(major(v)) });
    }
  }
  if (ax.grid !== "none") {
    for (const v of xt) if (!near(px(v), axisX)) lines.push({ kind: "grid", pts: [{ x: px(v), y: y0 }, { x: px(v), y: y1 }] });
    for (const v of yt) if (!near(py(v), axisY)) lines.push({ kind: "grid", pts: [{ x: x0, y: py(v) }, { x: x1, y: py(v) }] });
  }

  // The axes run the width and height of the box; with arrowheads they overshoot a little.
  const head = Math.max(AXES_ARROW, 4 * size);
  const over = ax.arrows ? head * 1.1 : 0;
  const right = { x: x1 + over, y: axisY }, top = { x: axisX, y: y0 - over };
  lines.push({ kind: "axis", pts: [{ x: x0, y: axisY }, right] });
  lines.push({ kind: "axis", pts: [{ x: axisX, y: y1 }, top] });
  if (ax.arrows) {
    const spread = (26 * Math.PI) / 180;
    const c = head * Math.cos(spread), d = head * Math.sin(spread);
    lines.push({ kind: "arrow", pts: [{ x: right.x - c, y: right.y - d }, right, { x: right.x - c, y: right.y + d }] });
    lines.push({ kind: "arrow", pts: [{ x: top.x - d, y: top.y + c }, top, { x: top.x + d, y: top.y + c }] });
  }

  const tick = Math.max(AXES_TICK, 2 * size);
  if (ax.marks) {
    for (const v of xt) if (!near(px(v), axisX)) lines.push({ kind: "tick", pts: [{ x: px(v), y: axisY - tick }, { x: px(v), y: axisY + tick }] });
    for (const v of yt) if (!near(py(v), axisY)) lines.push({ kind: "tick", pts: [{ x: axisX - tick, y: py(v) }, { x: axisX + tick, y: py(v) }] });
  }
  if (ax.numbers) {
    // Crossing at a true (0, 0): one "0" in its corner, instead of one on each axis.
    const origin = zeroX && zeroY;
    const gap = tick + 3;
    const shown = (v: number, step: number, every: number) => Math.round(v / step) % every === 0;
    for (const v of xt) {
      if ((origin && v === 0) || !shown(v, sx.step, sx.labelEvery)) continue;
      texts.push({ at: { x: px(v), y: axisY + gap }, text: formatTick(v, sx.step), align: "center", baseline: "top", size: AXES_FONT });
    }
    for (const v of yt) {
      if ((origin && v === 0) || !shown(v, sy.step, sy.labelEvery)) continue;
      texts.push({ at: { x: axisX - gap - 1, y: py(v) }, text: formatTick(v, sy.step), align: "right", baseline: "middle", size: AXES_FONT });
    }
    if (origin) texts.push({ at: { x: axisX - 4, y: axisY + 4 }, text: "0", align: "right", baseline: "top", size: AXES_FONT });
  }
  return { lines, texts };
}

/** Is `p` on the axes' box edge or one of the axes (within `tol`)? Dragging there moves them; inside, the shape tool draws. */
export function onAxesLines(s: Shape, size: number, p: Vec, tol: number): boolean {
  const { x0, y0, x1, y1 } = boxOf(s);
  const reach = tol + size / 2;
  const edge: Vec[] = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }];
  const parts = [edge, ...axesGeometry(s, size).lines.filter((l) => l.kind === "axis" || l.kind === "arrow").map((l) => l.pts)];
  return parts.some((line) => line.some((q, i) => i > 0 && distanceToSegment(p, line[i - 1]!, q) <= reach));
}

/** About how wide a label is (the UI font's digits are near 0.6 em). */
const textWidth = (t: AxesText) => t.text.length * t.size * 0.6;

/** Everything the axes draw, as a box (labels and arrowheads can reach outside the plot box). */
export function axesBounds(s: Shape, size: number, geom = axesGeometry(s, size)): BBox {
  const { x0, y0, x1, y1 } = boxOf(s);
  let minX = x0, minY = y0, maxX = x1, maxY = y1;
  const pad = size / 2;
  for (const l of geom.lines) {
    for (const p of l.pts) {
      minX = Math.min(minX, p.x - pad);
      minY = Math.min(minY, p.y - pad);
      maxX = Math.max(maxX, p.x + pad);
      maxY = Math.max(maxY, p.y + pad);
    }
  }
  for (const t of geom.texts) {
    const tw = textWidth(t);
    const left = t.align === "left" ? t.at.x : t.align === "center" ? t.at.x - tw / 2 : t.at.x - tw;
    const up = t.baseline === "top" ? t.at.y : t.baseline === "middle" ? t.at.y - t.size / 2 : t.at.y - t.size;
    minX = Math.min(minX, left);
    maxX = Math.max(maxX, left + tw);
    minY = Math.min(minY, up);
    maxY = Math.max(maxY, up + t.size);
  }
  return { minX, minY, maxX, maxY };
}
