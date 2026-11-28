// Turns untrusted JSON (pens.json, a stroke's pen snapshot) into valid presets.
// Never throws: anything unusable is dropped or replaced by the built-in default.
// Reads the format before named inks too: "color" (hex) becomes the nearest named ink
// when one is close, otherwise a custom ink; "blend: multiply" becomes the under layer.
import type { Curve } from "../engine/pressure";
import { MIN_SPRING_DRAG, type StabiliserMethod } from "../engine/stabilise";
import { clamp } from "../engine/vec";
import { nearestInk, parseInk, type InkRef } from "../ink/inks";
import { BUILTINS } from "./builtins";
import { isPenLook } from "./look";
import type { PenPreset, RendererKind } from "./types";

const RENDERERS: RendererKind[] = ["outline", "nib", "stamp", "marker"];

type MethodKind = StabiliserMethod["kind"];
export const DEFAULT_METHODS: Record<MethodKind, StabiliserMethod> = {
  none: { kind: "none" },
  oneEuro: { kind: "oneEuro", minCutoff: 1, beta: 0.02 },
  gaussian: { kind: "gaussian", sigma: 2 },
  pulledString: { kind: "pulledString", length: 4 },
  spring: { kind: "spring", mass: 6, drag: 0.5 },
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});

function num(v: unknown, fallback: number, lo: number, hi: number): number {
  return typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;
}

function parseMethod(v: unknown, fallback: StabiliserMethod): StabiliserMethod {
  const o = obj(v);
  const kind = o.kind;
  if (typeof kind !== "string" || !Object.hasOwn(DEFAULT_METHODS, kind)) return fallback;
  const base = (fallback.kind === kind ? fallback : DEFAULT_METHODS[kind as MethodKind]) as unknown as Record<string, number>;
  switch (kind as MethodKind) {
    case "none":
      return { kind: "none" };
    case "oneEuro":
      return { kind: "oneEuro", minCutoff: num(o.minCutoff, base.minCutoff!, 0.05, 10), beta: num(o.beta, base.beta!, 0, 1) };
    case "gaussian":
      return { kind: "gaussian", sigma: num(o.sigma, base.sigma!, 0.5, 10) };
    case "pulledString":
      return { kind: "pulledString", length: num(o.length, base.length!, 0, 30) };
    case "spring":
      return { kind: "spring", mass: num(o.mass, base.mass!, 1, 20), drag: num(o.drag, base.drag!, MIN_SPRING_DRAG, 1) };
    default:
      return fallback;
  }
}

function parseCurve(v: unknown, fallback: Curve): Curve {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => typeof n === "number" && Number.isFinite(n))) return fallback;
  return v.map((n: number) => clamp(n, 0, 1)) as Curve;
}

function parseInkField(v: Obj, fallback: InkRef): InkRef {
  const ink = parseInk(v.ink);
  if (ink) return ink;
  const hex = parseInk(v.color);
  if (hex) return nearestInk(hex) ?? hex;
  return fallback;
}

/** An optional switch: the value when it is a boolean, else the template's (if it has one). */
function flag<K extends string>(key: K, v: unknown, fallback: boolean | undefined): Partial<Record<K, boolean>> {
  const b = typeof v === "boolean" ? v : fallback;
  return b === undefined ? {} : ({ [key]: b } as Record<K, boolean>);
}

/** Built-in for a renderer, as the defaults for a preset that lacks a field. */
function templateFor(renderer: RendererKind, layer: unknown): PenPreset {
  if (renderer === "marker") return BUILTINS.find((b) => b.id === (layer === "under" ? "builtin:highlighter" : "builtin:marker"))!;
  return BUILTINS.find((b) => b.renderer === renderer)!;
}

function parseOne(v: unknown): PenPreset | null {
  if (!isObj(v)) return null;
  const renderer = v.renderer as RendererKind;
  if (!RENDERERS.includes(renderer)) return null;
  const layer = v.layer === "under" || v.layer === "ink" ? v.layer : v.blend === "multiply" ? "under" : v.blend === "source-over" ? "ink" : undefined;
  const t = templateFor(renderer, layer);
  const stab = obj(v.stabiliser);
  const pr = obj(v.pressure);
  const tp = obj(v.taper);
  const cl = obj(v.cleanup);
  // A stroke written on engine 2 saved its switches; one that is missing was off. Presets
  // (pens.json) take a missing switch from their built-in.
  const off = v.engine === 2 ? false : undefined;
  const nib = obj(v.nib);
  const st = obj(v.stamp);
  return {
    id: typeof v.id === "string" && v.id && !v.id.startsWith("builtin:") ? v.id : newId(),
    name: typeof v.name === "string" && v.name.trim() ? v.name : t.name,
    builtin: false,
    renderer,
    ink: parseInkField(v, t.ink),
    // Wide limits: a stroke's pen can be scaled with it (×0.05–×20), and must reload as it was.
    size: num(v.size, t.size, 0.01, 4000),
    opacity: num(v.opacity, t.opacity, 0.05, 1),
    stabiliser: {
      method: parseMethod(stab.method, t.stabiliser.method),
      catchUp: typeof stab.catchUp === "boolean" ? stab.catchUp : t.stabiliser.catchUp,
    },
    pressure: {
      curve: parseCurve(pr.curve, t.pressure.curve),
      smoothing: num(pr.smoothing, t.pressure.smoothing, 0, 1),
      minWidthRatio: num(pr.minWidthRatio, t.pressure.minWidthRatio, 0, 1),
      speedInfluence: num(pr.speedInfluence, t.pressure.speedInfluence, -1, 1),
    },
    taper: { start: num(tp.start, t.taper.start, 0, 8000), end: num(tp.end, t.taper.end, 0, 8000) },
    cleanup: {
      strength: num(cl.strength, t.cleanup.strength, 0, 1),
      ...flag("hooks", cl.hooks, off ?? t.cleanup.hooks),
      ...flag("loops", cl.loops, off ?? t.cleanup.loops),
    },
    nib: { angle: num(nib.angle, t.nib.angle, -180, 180), ratio: num(nib.ratio, t.nib.ratio, 0.05, 1) },
    stamp: {
      spacing: num(st.spacing, t.stamp.spacing, 0.05, 2),
      jitter: num(st.jitter, t.stamp.jitter, 0, 1),
      grain: num(st.grain, t.stamp.grain, 0, 1),
    },
    layer: layer ?? t.layer,
    ...(isPenLook(v.look) ? { look: v.look } : {}),
    ...(v.engine === 2 ? { engine: 2 as const } : {}),
  };
}

export function newId(): string {
  return "user:" + crypto.randomUUID();
}

export function parsePresets(json: unknown): PenPreset[] {
  if (!Array.isArray(json)) return [];
  return json.map(parseOne).filter((p): p is PenPreset => p !== null);
}
