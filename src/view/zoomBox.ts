// The zoom box: the part of the page the strip shows and the pen writes into.
// It always has the strip's shape, so the strip maps onto it uniformly. It stays on one
// sheet: between its first rule and its last (sheets.ts), and on the page sideways.
import { PAGE_WIDTH } from "../engine/constants";
import type { Vec } from "../engine/types";

export interface ZoomBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Ruled lines visible in the strip; sets the magnification. */
  lines: number;
}

export interface BoxEnv {
  /** Strip width / strip height on screen. */
  aspect: number;
  /** Line spacing in page units. */
  spacing: number;
  /** y of rule 0 on the current sheet (the bottom of its header band). Default 0. */
  top?: number;
  /** The last rule the box may write on (Infinity, the default, for endless paper). */
  last?: number;
}

export const MIN_LINES = 1.2;
export const MAX_LINES = 3;
/** The writing line's rule sits this far down the box. */
export const BASELINE = 0.75;

const clampLines = (lines: number) => Math.min(MAX_LINES, Math.max(MIN_LINES, lines));
const topOf = (env: BoxEnv) => env.top ?? 0;
const lastOf = (env: BoxEnv) => env.last ?? Infinity;

function sized(lines: number, env: BoxEnv): { w: number; h: number } {
  let h = lines * env.spacing;
  let w = h * env.aspect;
  if (w > PAGE_WIDTH) {
    w = PAGE_WIDTH;
    h = w / env.aspect;
  }
  return { w, h };
}

/** Keeps the box on the page sideways and its writing line between the sheet's first and last rule. */
function clamp(b: ZoomBox, env: BoxEnv): ZoomBox {
  const x = Math.min(Math.max(0, b.x), Math.max(0, PAGE_WIDTH - b.w));
  const top = topOf(env);
  let y = Math.max(b.y, top + env.spacing - BASELINE * b.h);
  const last = lastOf(env);
  if (Number.isFinite(last)) y = Math.min(y, top + last * env.spacing - BASELINE * b.h);
  return { ...b, x, y };
}

/** The line the box is writing on: the rule nearest its baseline, counted from the sheet's first rule. */
export function lineOf(b: ZoomBox, spacing: number, top = 0): number {
  return Math.round((b.y + BASELINE * b.h - top) / spacing);
}

/** The box sized for `env`, writing on `line` (rule at BASELINE of its height), starting at `x`. */
export function onLine(b: ZoomBox, line: number, x: number, env: BoxEnv): ZoomBox {
  const { w, h } = sized(b.lines, env);
  return clamp({ x, y: topOf(env) + line * env.spacing - BASELINE * h, w, h, lines: b.lines }, env);
}

export function createBox(env: BoxEnv, lines: number): ZoomBox {
  return onLine({ x: 0, y: 0, w: 0, h: 0, lines: clampLines(lines) }, 1, 0, env);
}

/** The spacing the box was sized with; only knowable while it is not capped at the page width. */
function spacingOf(b: ZoomBox, fallback: number): number {
  return b.w < PAGE_WIDTH - 1e-9 && b.lines > 0 ? b.h / b.lines : fallback;
}

/** Re-sizes for a new strip shape or spacing, keeping lines visible, line and x.
 *  `prevSpacing` is the spacing the box was laid out with, if the caller knows it. */
export function resizeBox(b: ZoomBox, env: BoxEnv, prevSpacing?: number): ZoomBox {
  const line = lineOf(b, prevSpacing ?? spacingOf(b, env.spacing), topOf(env));
  return onLine(b, Math.max(1, line), b.x, env);
}

export function setLines(b: ZoomBox, lines: number, env: BoxEnv): ZoomBox {
  return onLine({ ...b, lines: clampLines(lines) }, lineOf(b, env.spacing, topOf(env)), b.x, env);
}

/** On the sheet's last rule: a new line has to go to the next sheet. */
export function atLastLine(b: ZoomBox, env: BoxEnv): boolean {
  return lineOf(b, env.spacing, topOf(env)) >= lastOf(env);
}

export function newLine(b: ZoomBox, env: BoxEnv): ZoomBox {
  return onLine(b, lineOf(b, env.spacing, topOf(env)) + 1, 0, env);
}

/** At the right edge of the page: the next step wraps to a new line. */
export function atLineEnd(b: ZoomBox): boolean {
  return b.x >= PAGE_WIDTH - b.w - 1e-6;
}

/** Moves along by `step` box widths; at the right edge of the page, wraps to the next line. */
export function advance(b: ZoomBox, step: number, env: BoxEnv): ZoomBox {
  if (atLineEnd(b)) return newLine(b, env);
  return clamp({ ...b, x: b.x + step * b.w }, env);
}

/** After a stroke: advance when it ended in the zone at the right of the box (if enabled). */
export function shouldAdvance(b: ZoomBox, last: Vec, opts: { zone: number; onLift: boolean }): boolean {
  return opts.onLift && last.x > b.x + (1 - opts.zone) * b.w;
}

export function afterStroke(b: ZoomBox, last: Vec, opts: { zone: number; step: number; onLift: boolean }, env: BoxEnv): ZoomBox {
  return shouldAdvance(b, last, opts) ? advance(b, opts.step, env) : b;
}

export function moveBox(b: ZoomBox, dx: number, dy: number, env: BoxEnv): ZoomBox {
  return clamp({ ...b, x: b.x + dx, y: b.y + dy }, env);
}

/** The box for a tap on the page: on the tapped line, starting a little left of the tap. */
export function boxAtTap(b: ZoomBox, p: Vec, env: BoxEnv): ZoomBox {
  const line = Math.max(1, Math.ceil((p.y - topOf(env)) / env.spacing));
  const { w } = sized(b.lines, env);
  return onLine(b, line, p.x - 0.1 * w, env);
}
