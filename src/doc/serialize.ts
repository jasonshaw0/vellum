// Page <-> JSON. Samples are stored as flat [x, y, p, t, ...] arrays rounded to
// 3 decimals. Parsing never throws: unusable strokes are dropped.
import type { RawSample } from "../engine/types";
import { parsePresets } from "../pens/parse";
import type { PenPreset } from "../pens/types";
import type { Page, Stroke } from "./types";

const round = (v: number) => Math.round(v * 1000) / 1000;

export function serializePage(p: Page): string {
  return JSON.stringify({
    version: 1,
    date: p.date,
    strokes: p.strokes.map((s) => ({
      id: s.id,
      seed: s.seed,
      pen: s.pen,
      raw: s.raw.flatMap((q) => [round(q.x), round(q.y), round(q.p), round(q.t)]),
    })),
  });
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

export function parsePage(json: string, date: string): Page {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { date, strokes: [] };
  }
  const strokes = (data as { strokes?: unknown })?.strokes;
  if (!Array.isArray(strokes)) return { date, strokes: [] };
  return { date, strokes: strokes.map(parseStroke).filter((s): s is Stroke => s !== null) };
}
