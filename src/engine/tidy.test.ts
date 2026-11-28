import { describe, expect, it } from "vitest";
import { corner, distanceToPolyline, dot, hasNaN, hooked, line, nearlyClosed, shaky, smallLoop } from "./testing/synth";
import { findCorners, tidy, trimHooks, wobble } from "./tidy";
import type { RawSample, Vec } from "./types";
import { cumulativeLengths } from "./vec";

const opts = (o: Partial<Parameters<typeof tidy>[1]> = {}) => ({ strength: 1, hooks: false, loops: false, size: 2, hand: 1, ...o });
const length = (s: Vec[]) => cumulativeLengths(s)[s.length - 1]!;
/** Furthest any output point is from the input path. */
const dev = (out: Vec[], input: Vec[]) => Math.max(...out.map((p) => distanceToPolyline(p, input)));
function bbox(s: Vec[]) {
  const xs = s.map((p) => p.x), ys = s.map((p) => p.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
const diag = (s: Vec[]) => Math.hypot(bbox(s).w, bbox(s).h);
/** Sum of absolute direction changes along a path (radians). */
function turning(s: Vec[]): number {
  let sum = 0;
  for (let i = 2; i < s.length; i++) {
    const a = Math.atan2(s[i - 1]!.y - s[i - 2]!.y, s[i - 1]!.x - s[i - 2]!.x);
    const b = Math.atan2(s[i]!.y - s[i - 1]!.y, s[i]!.x - s[i - 1]!.x);
    let d = Math.abs(b - a);
    if (d > Math.PI) d = 2 * Math.PI - d;
    sum += d;
  }
  return sum;
}
/** Direction (degrees) from p towards the path point `along` units further on (or back). */
function pointAlong(s: Vec[], from: number, along: number): Vec {
  const cum = cumulativeLengths(s);
  const target = cum[from]! + along;
  let i = from;
  if (along > 0) while (i < s.length - 1 && cum[i]! < target) i++;
  else while (i > 0 && cum[i]! > target) i--;
  return s[i]!;
}
const angleBetween = (o: Vec, a: Vec, b: Vec) => {
  const u = Math.atan2(a.y - o.y, a.x - o.x), v = Math.atan2(b.y - o.y, b.x - o.x);
  let d = Math.abs(u - v) * (180 / Math.PI);
  if (d > 180) d = 360 - d;
  return d;
};
const nearest = (s: Vec[], p: Vec) => s.reduce((best, q, i) => (Math.hypot(q.x - p.x, q.y - p.y) < Math.hypot(s[best]!.x - p.x, s[best]!.y - p.y) ? i : best), 0);

describe("tidy keeps small writing", () => {
  it("a small loop keeps its shape and size", () => {
    const loop = smallLoop(4, 60, 0.3);
    const out = tidy(loop, opts());
    expect(dev(out, loop)).toBeLessThanOrEqual(0.03 * diag(loop) + 1e-6);
    expect(Math.abs(bbox(out).w - bbox(loop).w)).toBeLessThan(0.1 * bbox(loop).w);
    expect(Math.abs(bbox(out).h - bbox(loop).h)).toBeLessThan(0.1 * bbox(loop).h);
  });

  it("an i-dot stays a dot", () => {
    const d = dot(12);
    const out = tidy(d, opts({ hooks: true }));
    expect(out.length).toBeGreaterThan(0);
    expect(diag(out)).toBeLessThanOrEqual(4);
    expect(dev(out, d)).toBeLessThan(0.5);
  });

  it("the same wobble written zoomed in is a smaller shake of the hand: tidied less", () => {
    const loop = smallLoop(40, 400, 3);
    // Less tidying leaves more of the wobble's turning in.
    expect(turning(tidy(loop, opts({ hand: 3, size: 4 })))).toBeGreaterThan(turning(tidy(loop, opts({ hand: 1, size: 4 }))));
  });
});

describe("tidy keeps corners", () => {
  it("finds the vertex of a V", () => {
    const v = corner(60, 40, 80, 0.4);
    const c = findCorners(v, 1);
    expect(c.length).toBe(1);
    expect(Math.hypot(v[c[0]!]!.x, v[c[0]!]!.y)).toBeLessThan(1.5);
  });

  it("a circle has no corners", () => {
    expect(findCorners(smallLoop(30, 300, 0.2), 1)).toEqual([]);
  });

  it("the V stays sharp", () => {
    const v = corner(60, 40, 80, 0.4);
    const out = tidy(v, opts());
    const i = nearest(out, { x: 0, y: 0 });
    expect(Math.hypot(out[i]!.x, out[i]!.y)).toBeLessThan(1);
    const angle = angleBetween(out[i]!, pointAlong(out, i, -10), pointAlong(out, i, 10));
    expect(Math.abs(angle - 60)).toBeLessThan(10);
  });
});

describe("tidy removes only the wobble there is", () => {
  it("a clean line barely moves", () => {
    const l = line([0, 0], [150, 40], 150);
    expect(dev(tidy(l, opts()), l)).toBeLessThanOrEqual(0.2);
  });

  it("a shaky line comes out much smoother", () => {
    const s = shaky(200, 200, 2);
    expect(turning(tidy(s, opts({ size: 3 })))).toBeLessThan(0.5 * turning(s));
  });

  it("measures wobble", () => {
    expect(wobble(line([0, 0], [100, 0], 100))).toBeLessThan(0.01);
    expect(wobble(shaky(100, 100, 2))).toBeGreaterThan(0.3);
  });
});

describe("hooks", () => {
  const body = line([0, 0], [100, 0], 100);
  it("trims a lift-off hook", () => {
    const h = hooked(body, 5, 80, "end");
    const out = trimHooks(h, 1);
    const cut = length(h) - length(out);
    expect(cut).toBeGreaterThan(3.5);
    expect(cut).toBeLessThan(6.5);
    const a = out[out.length - 6]!, b = out[out.length - 1]!;
    expect(Math.abs(Math.atan2(b.y - a.y, b.x - a.x)) * (180 / Math.PI)).toBeLessThan(15);
  });

  it("trims a landing hook", () => {
    const h = hooked(body, 5, 100, "start");
    expect(length(h) - length(trimHooks(h, 1))).toBeGreaterThan(3.5);
  });

  it("leaves a stroke without hooks alone", () => {
    expect(trimHooks(body, 1)).toEqual(body);
  });

  it("keeps a deliberate flag, like the top of a 1", () => {
    const one = hooked(line([0, 0], [0, 25], 30, { p: 0.6 }), 3, 120, "start", 0.6);
    expect(trimHooks(one, 1.04)).toEqual(one);
    expect(trimHooks(one, 3)).toEqual(one);
  });

  it("never trims a short stroke", () => {
    const short = hooked(line([0, 0], [8, 0], 10), 3, 90, "both");
    expect(trimHooks(short, 1)).toEqual(short);
  });

  it("only when switched on", () => {
    const h = hooked(body, 5, 80, "end");
    expect(length(tidy(h, opts({ strength: 0.3 })))).toBeGreaterThan(length(h) - 1.5);
    expect(length(tidy(h, opts({ strength: 0.3, hooks: true })))).toBeLessThan(length(h) - 3);
  });
});

describe("loops", () => {
  const o = nearlyClosed(20, 20, 120);
  const gap = (s: Vec[]) => Math.hypot(s[s.length - 1]!.x - s[0]!.x, s[s.length - 1]!.y - s[0]!.y);
  it("closes a loop that nearly meets", () => {
    expect(gap(tidy(o, opts({ strength: 0.85, loops: true })))).toBeLessThan(0.5);
  });
  it("only when switched on and strong enough", () => {
    expect(gap(tidy(o, opts({ strength: 0.5, loops: true })))).toBeGreaterThan(gap(o) - 1);
    expect(gap(tidy(o, opts({ strength: 0.85, loops: false })))).toBeGreaterThan(gap(o) - 1);
  });
  it("doesn't close an open curve", () => {
    const arc = nearlyClosed(20, 120, 100);
    expect(gap(tidy(arc, opts({ strength: 0.85, loops: true })))).toBeGreaterThan(gap(arc) - 1);
  });
});

describe("tidy is safe", () => {
  it("leaves tiny inputs as they are", () => {
    const one: RawSample[] = [{ x: 1, y: 2, p: 0.5, t: 0 }];
    for (const s of [one, line([0, 0], [1, 0], 2), line([0, 0], [2, 1], 3), Array.from({ length: 20 }, (_, i) => ({ x: 5, y: 5, p: 0.5, t: i }))]) {
      const out = tidy(s, opts({ hooks: true, loops: true }));
      expect(out).toEqual(s);
    }
  });

  it("stays finite at any zoom", () => {
    for (const hand of [0.2, 12]) {
      for (const s of [smallLoop(4, 60, 0.3), shaky(200, 200, 2), corner(60, 40, 80, 0.4)]) {
        const out = tidy(s, opts({ hand, hooks: true, loops: true }));
        expect(hasNaN(out)).toBe(false);
        expect(out.length).toBeGreaterThan(1);
      }
    }
  });

  it("keeps pressure and time in range", () => {
    const s = shaky(200, 200, 2);
    const out = tidy(s, opts());
    expect(out[0]!.t).toBe(s[0]!.t);
    expect(out[out.length - 1]!.t).toBe(s[s.length - 1]!.t);
    expect(out.every((q) => q.p >= 0 && q.p <= 1)).toBe(true);
  });

  it("is quick on a long stroke", () => {
    // About 19 s of writing at 266 Hz, with a realistic shake.
    const s = shaky(2000, 5000, 0.6);
    tidy(s, opts({ hooks: true, loops: true }));
    const times = [0, 1, 2, 3, 4].map(() => {
      const t0 = performance.now();
      tidy(s, opts({ hooks: true, loops: true }));
      return performance.now() - t0;
    });
    // The quickest of five (after a warm-up): the suite runs files in parallel, which slows single runs.
    expect(Math.min(...times)).toBeLessThan(30);
  });
});
