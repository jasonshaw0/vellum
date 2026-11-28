import { describe, expect, it } from "vitest";
import { buildStroke, steadied } from "./pipeline";
import { HAND_REF } from "./constants";
import { LINEAR } from "./pressure";
import { RESAMPLE_SPACING } from "./constants";
import { distanceToPolyline, hasNaN, hooked, line, wave } from "./testing/synth";
import type { RawSample } from "./types";
import type { PenPreset } from "../pens/types";

function rawPen(o: Partial<PenPreset> = {}): PenPreset {
  return {
    id: "test", name: "test", builtin: false, renderer: "outline", ink: "carbon", size: 3, opacity: 1,
    stabiliser: { method: { kind: "none" }, catchUp: true },
    pressure: { curve: LINEAR, smoothing: 0, minWidthRatio: 1, speedInfluence: 0 },
    taper: { start: 0, end: 0 }, cleanup: { strength: 0 },
    nib: { angle: 40, ratio: 0.25 }, stamp: { spacing: 0.3, jitter: 0.15, grain: 0.6 }, layer: "ink",
    ...o,
  };
}

function directionChanges(pts: { x: number; y: number }[]): number {
  let changes = 0, prevSign = 0;
  for (let i = 2; i < pts.length; i++) {
    const a = pts[i - 2]!, b = pts[i - 1]!, c = pts[i]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const sign = Math.sign(cross);
    if (sign !== 0 && prevSign !== 0 && sign !== prevSign) changes++;
    if (sign !== 0) prevSign = sign;
  }
  return changes;
}

// Every JSON file in ./fixtures: either one stroke (RawSample[]) or several (RawSample[][]).
const fixtureFiles = import.meta.glob<unknown>("./fixtures/*.json", { eager: true, import: "default" });
const fixtures = Object.keys(fixtureFiles).map((k) => k.replace("./fixtures/", ""));
const loadFixture = (f: string): RawSample[][] => {
  const data = fixtureFiles[`./fixtures/${f}`] as RawSample[] | RawSample[][];
  return Array.isArray(data[0]) ? (data as RawSample[][]) : [data as RawSample[]];
};

describe("buildStroke", () => {
  it("with all smoothing off, the centreline passes by every raw sample", () => {
    const raw = line([0, 0], [200, 30], 120, { jitter: 2, seed: 5 });
    const g = buildStroke(raw, rawPen(), { final: true });
    for (const s of raw) expect(distanceToPolyline(s, g.points)).toBeLessThanOrEqual(RESAMPLE_SPACING);
  });

  it("turns a single sample into a visible dot", () => {
    const g = buildStroke([{ x: 10, y: 10, p: 0.5, t: 0 }], rawPen({ taper: { start: 5, end: 5 } }), { final: true });
    expect(g.points).toHaveLength(1);
    expect(g.points[0]!.w).toBeGreaterThan(0);
    for (const v of Object.values(g.bbox)) expect(Number.isFinite(v)).toBe(true);
  });

  it("returns empty geometry for an empty stroke", () => {
    expect(buildStroke([], rawPen(), { final: true })).toEqual({ points: [], bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 } });
  });

  it("bbox contains every point plus half its width", () => {
    const g = buildStroke(wave(300, { jitter: 1 }), rawPen({ size: 6 }), { final: true });
    for (const p of g.points) {
      expect(p.x - p.w / 2).toBeGreaterThanOrEqual(g.bbox.minX - 1e-9);
      expect(p.x + p.w / 2).toBeLessThanOrEqual(g.bbox.maxX + 1e-9);
      expect(p.y - p.w / 2).toBeGreaterThanOrEqual(g.bbox.minY - 1e-9);
      expect(p.y + p.w / 2).toBeLessThanOrEqual(g.bbox.maxY + 1e-9);
    }
  });

  it("cleanup on lift removes wobble", () => {
    const [raw] = loadFixture("synthetic-wave.json");
    const plain = buildStroke(raw!, rawPen(), { final: true });
    const tidy = buildStroke(raw!, rawPen({ cleanup: { strength: 0.8 } }), { final: true });
    expect(directionChanges(tidy.points)).toBeLessThan(directionChanges(plain.points));
  });

  it("cleanup only runs when the stroke is final", () => {
    const raw = wave(200, { jitter: 1.5, seed: 2 });
    const pen = rawPen({ cleanup: { strength: 1 } });
    expect(buildStroke(raw, pen, { final: false })).toEqual(buildStroke(raw, rawPen(), { final: false }));
  });

  for (const f of fixtures) {
    it(`fixture ${f} builds without NaN`, () => {
      for (const raw of loadFixture(f)) {
        const g = buildStroke(raw, rawPen({ cleanup: { strength: 0.5 }, taper: { start: 5, end: 10 } }), { final: true });
        expect(hasNaN(g.points)).toBe(false);
      }
    });
  }

  it("is fast enough for live preview and pen lift", () => {
    const raw = wave(2000, { jitter: 1.5, seed: 8 });
    const pen = rawPen({ stabiliser: { method: { kind: "gaussian", sigma: 2 }, catchUp: true }, cleanup: { strength: 1 } });
    const median = (final: boolean) => {
      const times: number[] = [];
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        buildStroke(raw, pen, { final });
        times.push(performance.now() - t0);
      }
      return times.sort((a, b) => a - b)[2]!;
    };
    expect(median(true)).toBeLessThan(16);
    expect(median(false)).toBeLessThan(4);
  });
});

describe("steadied", () => {
  const raw = line([0, 0], [150, 20], 150, { jitter: 1.5, seed: 9 });
  const string = rawPen({ stabiliser: { method: { kind: "pulledString", length: 6 }, catchUp: false } });
  it("engine 2 smooths by what the hand moved on screen", () => {
    const zoomed = steadied(raw, { ...string, engine: 2 }, { final: false, hand: 2 * HAND_REF });
    const page = steadied(raw, { ...string, stabiliser: { method: { kind: "pulledString", length: 3 }, catchUp: false } }, { final: false });
    expect(zoomed).toEqual(page);
  });
  it("older pens ignore the hand scale", () => {
    expect(steadied(raw, string, { final: false, hand: 5 })).toEqual(steadied(raw, string, { final: false }));
  });
  it("engine 2 without a hand scale is the reference zoom", () => {
    expect(steadied(raw, { ...string, engine: 2 }, { final: false })).toEqual(steadied(raw, string, { final: false }));
  });
});

describe("steadied on lift (engine 2)", () => {
  const body = hooked(line([0, 0], [100, 0], 100), 5, 80, "end");
  const len = (s: RawSample[]) => s.slice(1).reduce((a, q, i) => a + Math.hypot(q.x - s[i]!.x, q.y - s[i]!.y), 0);
  it("uses the new tidy: hooks trimmed", () => {
    const pen = rawPen({ engine: 2, cleanup: { strength: 0.3, hooks: true } });
    expect(len(steadied(body, pen, { final: true }))).toBeLessThan(len(body) - 3);
  });
  it("trims hooks even with the tidy at 0", () => {
    const pen = rawPen({ engine: 2, cleanup: { strength: 0, hooks: true } });
    expect(len(steadied(body, pen, { final: true }))).toBeLessThan(len(body) - 3);
  });
  it("not while writing, and not for older pens", () => {
    expect(len(steadied(body, rawPen({ engine: 2, cleanup: { strength: 0.3, hooks: true } }), { final: false }))).toBeCloseTo(len(body), 6);
    expect(len(steadied(body, rawPen({ cleanup: { strength: 0, hooks: true } }), { final: true }))).toBeCloseTo(len(body), 6);
  });
});
