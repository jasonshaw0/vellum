// Page <-> JSON. Samples are stored as flat [x, y, p, t, ...] arrays rounded to
// 3 decimals. Parsing never throws: unusable strokes are dropped.
import type { RawSample } from "../engine/types";
import { parsePresets } from "../pens/parse";
import type { PenPreset } from "../pens/types";
import type { Page, Stroke } from "./types";

/** The page file format this app writes; older ones are read, newer ones are left alone. */
export const PAGE_VERSION = 2;

const round = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Each stroke's JSON, made once. Strokes are never mutated (a change makes a new Stroke
 * object), so an autosave of a long page only encodes the strokes that changed.
 */
const strokeJson = new WeakMap<Stroke, string>();

function strokeText(s: Stroke): string {
  let t = strokeJson.get(s);
  if (t === undefined) {
    t = JSON.stringify({ id: s.id, seed: s.seed, pen: s.pen, raw: s.raw.flatMap((q) => [round(q.x), round(q.y), round(q.p), round(q.t)]) });
    strokeJson.set(s, t);
  }
  return t;
}

export function serializePage(p: Page): string {
  return `{"version":${PAGE_VERSION},"id":${JSON.stringify(p.id)},"strokes":[${p.strokes.map(strokeText).join(",")}]}`;
}

function parseStroke(v: unknown): Stroke | null {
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
  const raw: RawSample[] = [];
  for (let i = 0; i < flat.length; i += 4) raw.push({ x: flat[i]!, y: flat[i + 1]!, p: flat[i + 2]!, t: flat[i + 3]! });
  return { id: o.id, raw, pen: restored, seed: typeof o.seed === "number" && Number.isFinite(o.seed) ? o.seed : 1 };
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
  const o = data as { strokes?: unknown; version?: unknown };
  if (!Array.isArray(o.strokes)) return { kind: "unreadable" };
  const page: Page = { id, strokes: o.strokes.map(parseStroke).filter((s): s is Stroke => s !== null) };
  const version = typeof o.version === "number" ? o.version : 1;
  return version > PAGE_VERSION ? { kind: "newer", page } : { kind: "ok", page };
}
