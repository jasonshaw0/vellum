// Turns untrusted JSON (settings.json) into valid settings. Never throws: every field
// falls back to its default on its own. Version 1 files (before the tool case) keep their
// paper, writing, keys and theme; their pinned tools are dropped for the default case.
// Files from before the case could be edited (seven fixed slots) keep their tools' settings.
import { isFeel } from "../pens/feel";
import { isPaperSize } from "../doc/sheets";
import { clamp } from "../engine/vec";
import { parseInk } from "../ink/inks";
import { ACTION_IDS, MAX_BINDINGS } from "../keys/actions";
import { parseBinding, sameBinding, type Binding, type KeyBindings } from "../keys/binding";
import { parseAxesStyle } from "../doc/axes";
import { SHAPE_KINDS, type ShapeKind } from "../doc/shapes";
import { DEFAULT_ITEMS, DEFAULT_SETTINGS, ERASER_DEFAULTS, LASSO_DEFAULTS, LIMITS, MAX_CUSTOM_INKS, MAX_TOOLS, PEN_DEFAULTS, SHAPE_DEFAULTS, SIZE_PRESETS, WIDTH_MM, WRITING_KINDS } from "./defaults";
import type { PaperPattern, Settings, ToolItem, ToolKind, ToolSettings, WidthKind } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});

const PATTERNS: PaperPattern[] = ["blank", "ruled", "grid", "dots"];
const TOOL_KINDS: ToolKind[] = [...WRITING_KINDS, "shape", "eraser", "lasso"];
const COLOR = /^#[0-9a-f]{6}$/i;
/** Page units before the 1120-wide page (version 1 spacing). */
const LEGACY_SCALE = 0.7;

function num(v: unknown, fallback: number, [lo, hi]: readonly [number, number]): number {
  return typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;
}
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);
const colorOrAuto = (v: unknown, fallback: string): string => (v === "auto" ? "auto" : typeof v === "string" && COLOR.test(v) ? v.toLowerCase() : fallback);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === "string") : []);

function parseKeys(v: unknown): KeyBindings {
  const o = obj(v);
  const keys = {} as KeyBindings;
  for (const id of ACTION_IDS) {
    const raw = o[id];
    if (!Array.isArray(raw)) {
      keys[id] = DEFAULT_SETTINGS.keys[id].map((b) => ({ ...b }));
      continue;
    }
    const list: Binding[] = [];
    for (const r of raw) {
      const b = parseBinding(r);
      if (b && !list.some((x) => sameBinding(x, b))) list.push(b);
    }
    keys[id] = list.slice(0, MAX_BINDINGS);
  }
  return keys;
}

/** One tool from the file, or null if it is not one; `fallbackId` when it has no id. */
function parseItem(v: unknown, fallbackId: string): ToolItem | null {
  const o = obj(v);
  const kind = o.kind as ToolKind;
  if (!TOOL_KINDS.includes(kind)) return null;
  const id = typeof o.id === "string" && o.id ? o.id : fallbackId;
  const backAfter = bool(o.backAfter, false);
  if (kind === "lasso") return { id, kind, mode: o.mode === "rect" ? "rect" : LASSO_DEFAULTS.mode, backAfter };
  if (kind === "shape") {
    const d = SHAPE_DEFAULTS, r = WIDTH_MM.shape;
    return {
      id,
      kind,
      shape: SHAPE_KINDS.includes(o.shape as ShapeKind) ? (o.shape as ShapeKind) : d.shape,
      ink: parseInk(o.ink) ?? d.ink,
      mm: num(o.mm, d.mm, [r.min, r.max]),
      fill: o.fill === "tint" ? "tint" : "none",
      snap: bool(o.snap, d.snap),
      backAfter,
    };
  }
  if (kind === "eraser") {
    return { id, kind, mm: num(o.mm, ERASER_DEFAULTS.mm, LIMITS.eraserMm), mode: o.mode === "stroke" ? "stroke" : ERASER_DEFAULTS.mode, backAfter };
  }
  const d = PEN_DEFAULTS[kind], r = WIDTH_MM[kind];
  return {
    id,
    kind,
    preset: typeof o.preset === "string" && o.preset ? o.preset : d.preset,
    ink: parseInk(o.ink) ?? d.ink,
    mm: num(o.mm, d.mm, [r.min, r.max]),
    ...(isFeel(o.feel) ? { feel: o.feel } : {}),
  };
}

/** The case's tools: the list, or (older files) the seven fixed slots made into one. */
function parseItems(t: Obj): ToolItem[] {
  if (Array.isArray(t.items)) {
    const out: ToolItem[] = [];
    const ids = new Set<string>();
    t.items.forEach((v, i) => {
      const it = parseItem(v, `tool-${i}`);
      if (!it || out.length >= MAX_TOOLS) return;
      if (ids.has(it.id)) it.id = `${it.id}-${i}`;
      ids.add(it.id);
      out.push(it);
    });
    if (out.length) return out;
  }
  const slots = obj(t.slots);
  return DEFAULT_ITEMS.map((d) => {
    if (d.kind === "shape") return d;
    if (d.kind === "eraser") return parseItem({ ...d, mm: t.eraserMm, mode: t.eraserMode }, d.id)!;
    if (d.kind === "lasso") return parseItem({ ...d, mode: t.lassoMode }, d.id)!;
    return parseItem({ ...d, ...obj(slots[d.kind]), kind: d.kind, id: d.id }, d.id)!;
  });
}

function parseTools(v: unknown): ToolSettings {
  const t = obj(v);
  const items = parseItems(t);
  return {
    items,
    active: typeof t.active === "string" && items.some((i) => i.id === t.active) ? t.active : items[0]!.id,
    sizes: parseSizes(t.sizes),
    customInks: strings(t.customInks)
      .filter((c) => COLOR.test(c))
      .map((c) => c.toLowerCase())
      .slice(0, MAX_CUSTOM_INKS),
  };
}

/** Five widths per tool, each kept to the tool's range; anything missing takes the default. */
function parseSizes(v: unknown): Record<WidthKind, number[]> {
  const o = obj(v);
  const kinds = [...WRITING_KINDS, "shape", "eraser"] as const;
  return Object.fromEntries(
    kinds.map((k) => {
      const d = DEFAULT_SETTINGS.tools.sizes[k];
      const list = Array.isArray(o[k]) ? (o[k] as unknown[]) : [];
      const r = WIDTH_MM[k];
      return [k, Array.from({ length: SIZE_PRESETS }, (_, i) => num(list[i], d[i]!, [r.min, r.max]))];
    }),
  ) as Record<WidthKind, number[]>;
}

export function parseSettings(json: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const root = obj(json);
  const v1 = root.version !== 2;
  const p = obj(root.paper);
  const w = obj(root.writing);
  const a = obj(root.appearance);
  const pdf = obj(root.pdf);
  const legacyPitch = typeof p.spacing === "number" ? Math.round(p.spacing * LEGACY_SCALE) : undefined;
  return {
    version: 2,
    paper: {
      pattern: PATTERNS.includes(p.pattern as PaperPattern) ? (p.pattern as PaperPattern) : d.paper.pattern,
      // Version 1 colours were for the old fixed-white paper; follow the theme instead.
      paperColor: v1 ? "auto" : colorOrAuto(p.paperColor, d.paper.paperColor),
      lineColor: v1 ? "auto" : colorOrAuto(p.lineColor, d.paper.lineColor),
      lineStrength: num(p.lineStrength, d.paper.lineStrength, LIMITS.lineStrength),
      pitch: num(v1 ? legacyPitch : p.pitch, d.paper.pitch, LIMITS.pitch),
      marginLine: v1 ? d.paper.marginLine : bool(p.marginLine, d.paper.marginLine),
      size: isPaperSize(p.size) ? p.size : d.paper.size,
    },
    writing: {
      stripLines: num(w.stripLines, d.writing.stripLines, LIMITS.stripLines),
      stripHeight: num(w.stripHeight, d.writing.stripHeight, LIMITS.stripHeight),
      advanceZone: num(w.advanceZone, d.writing.advanceZone, LIMITS.advanceZone),
      advanceStep: num(w.advanceStep, d.writing.advanceStep, LIMITS.advanceStep),
      advanceOnLift: bool(w.advanceOnLift, d.writing.advanceOnLift),
      stripGuide: bool(w.stripGuide, d.writing.stripGuide),
    },
    keys: parseKeys(root.keys),
    tools: parseTools(root.tools),
    appearance: {
      // Version 1 was dark by default; the app now starts light.
      theme: !v1 && (a.theme === "light" || a.theme === "dark") ? a.theme : d.appearance.theme,
      cursor: a.cursor === "ring" || a.cursor === "crosshair" || a.cursor === "none" ? a.cursor : "dot",
      uiScale: a.uiScale === "auto" || a.uiScale === undefined ? "auto" : num(a.uiScale, 1, LIMITS.uiScale),
    },
    axes: parseAxesStyle(root.axes),
    pdf: {
      writeOutside: bool(pdf.writeOutside, d.pdf.writeOutside),
      margin: pdf.margin === "small" || pdf.margin === "medium" || pdf.margin === "large" ? pdf.margin : d.pdf.margin,
    },
  };
}
