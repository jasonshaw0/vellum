// Turns untrusted JSON (settings.json) into valid settings. Never throws: every field
// falls back to its default on its own. Version 1 files (before the tool case) keep their
// paper, writing, keys and theme; their pinned tools are dropped for the seven slots.
import { isPaperSize } from "../doc/sheets";
import { clamp } from "../engine/vec";
import { parseInk } from "../ink/inks";
import { ACTION_IDS, MAX_BINDINGS } from "../keys/actions";
import { parseBinding, sameBinding, type Binding, type KeyBindings } from "../keys/binding";
import { DEFAULT_SETTINGS, LIMITS, MAX_CUSTOM_INKS, SIZE_PRESETS, WIDTH_MM, WRITING_KINDS } from "./defaults";
import type { PaperPattern, Settings, SlotSettings, ToolKind, WritingKind } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});

const PATTERNS: PaperPattern[] = ["blank", "ruled", "grid", "dots"];
const TOOL_KINDS: ToolKind[] = [...WRITING_KINDS, "eraser", "lasso"];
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

function parseSlot(kind: WritingKind, v: unknown): SlotSettings {
  const d = DEFAULT_SETTINGS.tools.slots[kind];
  const o = obj(v);
  const r = WIDTH_MM[kind];
  return {
    preset: typeof o.preset === "string" && o.preset ? o.preset : d.preset,
    ink: parseInk(o.ink) ?? d.ink,
    mm: num(o.mm, d.mm, [r.min, r.max]),
  };
}

/** Five widths per tool, each kept to the tool's range; anything missing takes the default. */
function parseSizes(v: unknown): Record<WritingKind | "eraser", number[]> {
  const o = obj(v);
  const kinds = [...WRITING_KINDS, "eraser"] as const;
  return Object.fromEntries(
    kinds.map((k) => {
      const d = DEFAULT_SETTINGS.tools.sizes[k];
      const list = Array.isArray(o[k]) ? (o[k] as unknown[]) : [];
      const r = WIDTH_MM[k];
      return [k, Array.from({ length: SIZE_PRESETS }, (_, i) => num(list[i], d[i]!, [r.min, r.max]))];
    }),
  ) as Record<WritingKind | "eraser", number[]>;
}

export function parseSettings(json: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const root = obj(json);
  const v1 = root.version !== 2;
  const p = obj(root.paper);
  const w = obj(root.writing);
  const t = obj(root.tools);
  const a = obj(root.appearance);
  const slots = obj(t.slots);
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
    },
    keys: parseKeys(root.keys),
    tools: {
      slots: Object.fromEntries(WRITING_KINDS.map((k) => [k, parseSlot(k, slots[k])])) as Record<WritingKind, SlotSettings>,
      active: TOOL_KINDS.includes(t.active as ToolKind) ? (t.active as ToolKind) : d.tools.active,
      eraserMm: num(t.eraserMm, d.tools.eraserMm, LIMITS.eraserMm),
      eraserMode: t.eraserMode === "stroke" || t.eraserMode === "pixel" ? t.eraserMode : d.tools.eraserMode,
      lassoMode: t.lassoMode === "rect" || t.lassoMode === "free" ? t.lassoMode : d.tools.lassoMode,
      sizes: parseSizes(t.sizes),
      customInks: strings(t.customInks)
        .filter((c) => COLOR.test(c))
        .map((c) => c.toLowerCase())
        .slice(0, MAX_CUSTOM_INKS),
    },
    appearance: {
      // Version 1 was dark by default; the app now starts light.
      theme: !v1 && (a.theme === "light" || a.theme === "dark") ? a.theme : d.appearance.theme,
      cursor: a.cursor === "ring" || a.cursor === "crosshair" || a.cursor === "none" ? a.cursor : "dot",
      uiScale: a.uiScale === "auto" || a.uiScale === undefined ? "auto" : num(a.uiScale, 1, LIMITS.uiScale),
    },
  };
}
