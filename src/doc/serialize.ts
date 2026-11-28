// Note <-> JSON. Samples are stored as flat [x, y, p, t, ...] arrays rounded to
// 3 decimals. Parsing never throws: unusable strokes are dropped.
//
// Version 3 adds the paper size and sheet count, and named inks in pen snapshots.
// Versions 1 and 2 were one endless 1600-unit-wide sheet: they open as Infinite paper,
// scaled to today's 1120-unit page.
import { parseImage } from "./image";
import { parseShape } from "./shapes";
import type { RawSample } from "../engine/types";
import { isPaperSize, type SheetSpec } from "./sheets";
import { parsePresets } from "../pens/parse";
import type { PenPreset } from "../pens/types";
import type { Page, Stroke } from "./types";

/**
 * The newest page format this app reads and writes; newer ones are left alone. Version 4 adds
 * PDF sheets, images, rotated shapes and axes. A note using none of them is still written as
 * version 3, so older Vellums keep editing it.
 */
export const PAGE_VERSION = 4;
/** Page width before version 3 relative to today's (1120 / 1600). */
const LEGACY_SCALE = 0.7;

const round = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Each stroke's JSON, made once. Strokes are never mutated (a change makes a new Stroke
 * object), so an autosave of a long page only encodes the strokes that changed.
 */
const strokeJson = new WeakMap<Stroke, string>();

function strokeText(s: Stroke): string {
  let t = strokeJson.get(s);
  if (t === undefined) {
    const shape = s.shape && {
      kind: s.shape.kind,
      a: [round(s.shape.a.x), round(s.shape.a.y)],
      b: [round(s.shape.b.x), round(s.shape.b.y)],
      fill: s.shape.fill,
      ...(s.shape.rot ? { rot: s.shape.rot } : {}),
      ...(s.shape.axes ? { axes: s.shape.axes } : {}),
    };
    const g = s.image;
    const image = g && { asset: g.asset, mime: g.mime, a: [round(g.a.x), round(g.a.y)], b: [round(g.b.x), round(g.b.y)], rot: g.rot, flipX: g.flipX, flipY: g.flipY };
    t = JSON.stringify({ id: s.id, seed: s.seed, pen: s.pen, raw: s.raw.flatMap((q) => [round(q.x), round(q.y), round(q.p), round(q.t)]), ...(s.hand ? { hand: round(s.hand) } : {}), ...(shape ? { shape } : {}), ...(image ? { image } : {}) });
    strokeJson.set(s, t);
  }
  return t;
}

/** Does the note use anything only version 4 can hold? */
function needsV4(p: Page): boolean {
  return !!p.sheetSpecs?.length || p.strokes.some((s) => s.image || s.shape?.rot || s.shape?.kind === "axes");
}

export function serializePage(p: Page): string {
  const v = needsV4(p) ? 4 : 3;
  const specs = p.sheetSpecs?.length ? `,"sheetSpecs":${JSON.stringify(p.sheetSpecs)}` : "";
  return `{"version":${v},"id":${JSON.stringify(p.id)},"size":${JSON.stringify(p.size)},"sheets":${p.sheets}${specs},"strokes":[${p.strokes.map(strokeText).join(",")}]}`;
}

function parseStroke(v: unknown, legacy: boolean): Stroke | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id) return null;
  const flat = o.raw;
  if (!Array.isArray(flat) || flat.length < 4 || flat.length % 4 !== 0) return null;
  if (!flat.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [pen] = parsePresets([o.pen]);
  if (!pen) return null;
  // parsePresets renames "builtin:" ids on purpose; a stroke's pen snapshot keeps its origin.
  const src = o.pen as Partial<PenPreset>;
  const restored: PenPreset = {
    ...pen,
    id: typeof src.id === "string" ? src.id : pen.id,
    builtin: src.builtin === true,
  };
  const k = legacy ? LEGACY_SCALE : 1;
  if (legacy) {
    restored.size *= k;
    restored.taper = { start: restored.taper.start * k, end: restored.taper.end * k };
  }
  const raw: RawSample[] = [];
  for (let i = 0; i < flat.length; i += 4) raw.push({ x: flat[i]! * k, y: flat[i + 1]! * k, p: flat[i + 2]!, t: flat[i + 3]! });
  const stroke: Stroke = { id: o.id, raw, pen: restored, seed: typeof o.seed === "number" && Number.isFinite(o.seed) ? o.seed : 1 };
  if (!legacy && typeof o.hand === "number" && Number.isFinite(o.hand) && o.hand > 0) stroke.hand = round(Math.min(1000, Math.max(0.001, o.hand)));
  // Shapes came after the legacy formats; a damaged one is kept as plain ink.
  const shape = legacy ? null : parseShape(o.shape);
  if (shape) stroke.shape = shape;
  const image = legacy ? null : parseImage(o.image);
  if (image) stroke.image = image;
  return stroke;
}

const finiteNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** A PDF note's sheets: anything malformed is dropped (that sheet becomes plain paper). */
function parseSpecs(v: unknown): SheetSpec[] {
  if (!Array.isArray(v)) return [];
  const out: SheetSpec[] = [];
  for (const x of v) {
    if (typeof x !== "object" || x === null) continue;
    const o = x as Record<string, unknown>;
    if (!finiteNum(o.h) || o.h < 50 || o.h > 20000) continue;
    const spec: SheetSpec = { h: o.h };
    const pdf = o.pdf as Record<string, unknown> | undefined;
    const rect = pdf?.rect as Record<string, unknown> | undefined;
    if (pdf && typeof pdf.asset === "string" && pdf.asset && finiteNum(pdf.page) && rect && [rect.x, rect.y, rect.w, rect.h].every(finiteNum)) {
      spec.pdf = { asset: pdf.asset, page: Math.max(0, Math.floor(pdf.page)), rect: { x: rect.x as number, y: rect.y as number, w: rect.w as number, h: rect.h as number } };
    }
    out.push(spec);
  }
  return out;
}

export type PageRead = { kind: "ok"; page: Page } | { kind: "newer"; page: Page } | { kind: "unreadable" };

/**
 * Reads a page file. Unparseable files are "unreadable" (never quietly empty, so they are
 * not saved over); files from a newer app are "newer", parsed as far as possible.
 */
export function readPage(json: string, id: string): PageRead {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { kind: "unreadable" };
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return { kind: "unreadable" };
  const o = data as { strokes?: unknown; version?: unknown; size?: unknown; sheets?: unknown };
  if (!Array.isArray(o.strokes)) return { kind: "unreadable" };
  const version = typeof o.version === "number" ? o.version : 1;
  const legacy = version < 3;
  const strokes = o.strokes.map((s) => parseStroke(s, legacy)).filter((s): s is Stroke => s !== null);
  const size = legacy ? "infinite" : isPaperSize(o.size) ? o.size : "a4";
  const sheets = typeof o.sheets === "number" && Number.isFinite(o.sheets) ? Math.max(1, Math.floor(o.sheets)) : 1;
  const specs = size === "infinite" ? [] : parseSpecs((o as { sheetSpecs?: unknown }).sheetSpecs);
  const page: Page = { id, size, sheets, strokes, ...(specs.length ? { sheetSpecs: specs } : {}) };
  return version > PAGE_VERSION ? { kind: "newer", page } : { kind: "ok", page };
}
