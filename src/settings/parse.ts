// Turns untrusted JSON (localStorage) into valid settings. Never throws:
// every field falls back to its default on its own.
import { clamp } from "../engine/vec";
import { ACTION_IDS, MAX_BINDINGS } from "../keys/actions";
import { parseBinding, sameBinding, type Binding, type KeyBindings } from "../keys/binding";
import { DEFAULT_SETTINGS, LIMITS } from "./defaults";
import type { PaperPattern, Settings } from "./types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});

const PATTERNS: PaperPattern[] = ["blank", "ruled", "grid", "dots"];
const COLOR = /^#[0-9a-f]{6}$/i;
const MAX_RECENT = 8;

function num(v: unknown, fallback: number, [lo, hi]: readonly [number, number]): number {
  return typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;
}
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);
const color = (v: unknown, fallback: string): string => (typeof v === "string" && COLOR.test(v) ? v : fallback);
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

export function parseSettings(json: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const root = obj(json);
  const p = obj(root.paper);
  const w = obj(root.writing);
  const t = obj(root.tools);
  const a = obj(root.appearance);
  return {
    version: 1,
    paper: {
      pattern: PATTERNS.includes(p.pattern as PaperPattern) ? (p.pattern as PaperPattern) : d.paper.pattern,
      paperColor: color(p.paperColor, d.paper.paperColor),
      lineColor: color(p.lineColor, d.paper.lineColor),
      lineStrength: num(p.lineStrength, d.paper.lineStrength, LIMITS.lineStrength),
      spacing: num(p.spacing, d.paper.spacing, LIMITS.spacing),
      marginLine: bool(p.marginLine, d.paper.marginLine),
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
      pinned: strings(t.pinned),
      known: strings(t.known),
      eraserRadius: num(t.eraserRadius, d.tools.eraserRadius, LIMITS.eraserRadius),
      recentColors: strings(t.recentColors).filter((c) => COLOR.test(c)).slice(0, MAX_RECENT),
    },
    appearance: {
      theme: a.theme === "light" || a.theme === "dark" ? a.theme : d.appearance.theme,
      tuckDelayMs: num(a.tuckDelayMs, d.appearance.tuckDelayMs, LIMITS.tuckDelayMs),
      showStatus: bool(a.showStatus, d.appearance.showStatus),
    },
  };
}
