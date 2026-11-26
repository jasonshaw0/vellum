# Pen Engine + Pen Lab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A stroke engine in which every smoothing stage can be swapped and tuned, 7 built-in pen presets, four renderers, and a Pen Lab screen for tuning and saving custom pens.

**Architecture:** `src/engine/` holds pure, batch TypeScript functions with no DOM: raw samples go in and stroke geometry comes out. The live preview re-runs the whole pipeline on every frame (strokes are at most a few thousand samples). `src/render/` turns geometry into polygons and stamps (pure), plus one DOM file that paints them. `src/pens/` holds the preset types, built-ins, validation and an in-memory store. `src/input/capture.ts` turns pointer events into raw samples. `src/ui/penLab/` is the Svelte UI.

**Tech Stack:** TypeScript 6 (strict), Svelte 5 (runes), Vite 8, Vitest 5, Canvas 2D.

**Spec:** `docs/superpowers/specs/2026-11-25-pcnotes-design.md` (steps "2. Pen engine + Pen Lab" and "Stroke pipeline" / "Pen presets and Pen Lab").

## Global Constraints

- Nothing under `src/engine/`, `src/render/geometry*`, `src/render/outline.ts`, `src/render/stamp.ts` or `src/pens/` may import or reference DOM types. Only `src/render/draw.ts`, `src/input/` and `src/ui/` may.
- Units: page units. `PAGE_WIDTH = 1600`, `LINE_SPACING = 64` (exported from `src/engine/constants.ts`). Time `t` in milliseconds (`PointerEvent.timeStamp`). Pressure `p` is in 0..1.
- Raw samples are never mutated. Every stage returns new arrays.
- Predicted pointer samples are used only for the live preview and are never stored.
- Smoothing must be removable: with stabiliser `none`, cleanup `0`, taper `0/0` and a linear curve, the centreline passes within `RESAMPLE_SPACING` of every raw sample.
- Built-in presets are read-only.
- Until step 4 adds the notes folder, user presets are saved under `localStorage` key `pcnotes.pens`. The store serialises to the same JSON that will later go into `pens.json`.
- Commit after each task with a `feat:`/`test:` style message ending in the session attribution line.

## Review Focus

1. **A tap or dot (1 sample, or several samples at the same spot)** must render a visible round dot, never nothing and never NaN. Tested in Tasks 4, 6 and 7.
2. **Pen held still mid-stroke (repeated identical samples)** must not produce NaN normals or spikes in the outline. Tested in Tasks 4 and 7.
3. **Pressure 0 samples.** Windows Ink often reports p=0 on the first contact sample. These must give the minimum width, not zero width or a gap. Tested in Task 3.
4. **Hairpin turns (direction reverses)** must not cut a notch through the stroke or leave a spike. Tested in Task 7.
5. **A corrupt or old `pcnotes.pens`** in storage must fall back to the built-ins and must never stop the app opening. Tested in Task 9.

---

## File structure

```
src/engine/constants.ts      PAGE_WIDTH, LINE_SPACING, RESAMPLE_SPACING, SPEED_REF
src/engine/types.ts          RawSample, StrokePoint, StrokeGeometry, configs
src/engine/vec.ts            dist, lerp, arc-length helpers
src/engine/random.ts         mulberry32 seeded PRNG
src/engine/testing/synth.ts  seeded synthetic strokes for tests
src/engine/stabilise.ts      5 stabilisers + catch-up
src/engine/pressure.ts       curve, pressure smoothing, widths
src/engine/geometry.ts       centripetal Catmull-Rom, resample, taper
src/engine/cleanup.ts        RDP + Schneider fit
src/engine/pipeline.ts       buildStroke()
src/engine/fixtures/*.json   recorded strokes (synthetic now, real later)
src/render/outline.ts        centreline → polygons (round/flat caps, hairpin split, nib)
src/render/stamp.ts          stamp placement, seeded PRNG
src/render/draw.ts           (DOM) paint StrokeGeometry with a preset
src/pens/types.ts            PenPreset
src/pens/builtins.ts         7 built-in presets
src/pens/parse.ts            validate/clamp/fill defaults
src/pens/store.ts            in-memory preset store
src/input/capture.ts         (DOM) pointer events → RawSample
src/ui/penLab/*.svelte       Pen Lab
```

---

### Task 1: Core types, constants, vector helpers, synthetic strokes

**Files:** Create `src/engine/constants.ts`, `src/engine/types.ts`, `src/engine/vec.ts`, `src/engine/random.ts` (`export function mulberry32(seed: number): () => number`), `src/engine/testing/synth.ts`. Test: `src/engine/vec.test.ts`.

**Interfaces – Produces:**
```ts
// constants.ts
export const PAGE_WIDTH = 1600, LINE_SPACING = 64, RESAMPLE_SPACING = 1, SPEED_REF = 2; // SPEED_REF: page units / ms

// types.ts
export interface RawSample { x: number; y: number; p: number; t: number }
export interface StrokePoint { x: number; y: number; p: number; t: number; w: number } // w = full width
export interface StrokeGeometry { points: StrokePoint[]; bbox: { minX: number; minY: number; maxX: number; maxY: number } }

// vec.ts
export function dist(a: {x:number;y:number}, b: {x:number;y:number}): number;
export function cumulativeLengths(pts: {x:number;y:number}[]): number[];   // [0, d01, d01+d12, ...]
export function lerpSample(a: RawSample, b: RawSample, u: number): RawSample; // lerps x,y,p,t
export function dedupe<T extends {x:number;y:number}>(pts: T[], eps?: number): T[]; // drops consecutive points closer than eps (default 1e-6); keeps last

// testing/synth.ts
// (mulberry32 lives in src/engine/random.ts so production code never imports testing helpers)
export function line(from: [number,number], to: [number,number], n: number, opts?: { jitter?: number; seed?: number; dtMs?: number; p?: number | ((u:number)=>number) }): RawSample[];
export function wave(n: number, opts?: { amp?: number; length?: number; jitter?: number; seed?: number; dtMs?: number }): RawSample[];
export function hairpin(n: number): RawSample[];  // right 100 units then straight back left
export function distanceToSegment(pt:{x:number;y:number}, a:{x:number;y:number}, b:{x:number;y:number}): number;
```
`dtMs` defaults to 1000/266 (the tablet's report rate). `line` puts `t` at 0, dt, 2dt and so on.

- [ ] **Step 1: Write failing tests** in `vec.test.ts`:
  - `cumulativeLengths([{x:0,y:0},{x:3,y:4},{x:3,y:8}])` equals `[0,5,9]`.
  - `lerpSample({x:0,y:0,p:0,t:0},{x:10,y:20,p:1,t:10},0.5)` equals `{x:5,y:10,p:0.5,t:5}`.
  - `dedupe` of `[A, A, B, B]` has length 2 and ends with B.
  - `line([0,0],[100,0],11,{jitter:2,seed:1})` is deterministic: two calls are deep-equal, and every `|y| <= 2`.
- [ ] **Step 2:** `npx vitest run src/engine/vec.test.ts` → FAIL (module not found).
- [ ] **Step 3:** Implement the four files above.
- [ ] **Step 4:** Run again → PASS. Run `npm run check` → 0 errors.
- [ ] **Step 5:** Commit. This first commit also includes the existing scaffold, spike and docs: `git add -A && git commit -m "feat: scaffold, prototype, engine core types"`.

---

### Task 2: Stabilisers

**Files:** Create `src/engine/stabilise.ts`. Test: `src/engine/stabilise.test.ts`.

**Interfaces:**
- Consumes: `RawSample`, `dist`, `lerpSample` (Task 1).
- Produces:
```ts
export type StabiliserMethod =
  | { kind: 'none' }
  | { kind: 'oneEuro'; minCutoff: number; beta: number }   // Hz, dCutoff fixed at 1 Hz
  | { kind: 'gaussian'; sigma: number }                     // in samples
  | { kind: 'pulledString'; length: number }                // page units
  | { kind: 'spring'; mass: number; drag: number };         // mass >= 1, drag 0..1
export interface StabiliserConfig { method: StabiliserMethod; catchUp: boolean }
export function stabilise(raw: RawSample[], cfg: StabiliserConfig): RawSample[];
```

Algorithms. `p` and `t` always pass through from the raw sample at the same index; only x and y are filtered.
- **oneEuro:** the standard One Euro filter (Casiez et al. 2012), applied to x and y separately. `dt` is in seconds from the `t` differences, clamped to at least 0.001.
- **gaussian:** each output point i is the Gaussian-weighted mean over the window `i±ceil(3σ)`. The window shrinks symmetrically near the ends, so output[0] equals raw[0] and the last output equals the last raw.
- **pulledString:** the cursor starts at raw[0]. For each sample, if `dist(cursor, s) > length`, move the cursor toward s until the distance equals `length`, then emit it. Otherwise emit nothing. Always emit the first point.
- **spring:** `vel = vel*(1-drag) + (target-pos)/mass; pos += vel` once per raw sample. Emit every step.
- **catchUp:** if true and the last output differs from the last raw sample, append points spaced `RESAMPLE_SPACING` along the straight line to the last raw sample, ending exactly on it. `t` and `p` are copied from the last raw sample.
- Empty input returns `[]`. A single sample is returned as-is for every method.

- [ ] **Step 1: Write failing tests:**
  - `none` returns a deep copy equal to the input (not the same reference).
  - For each of `oneEuro{1,0.01}`, `gaussian{3}`, `pulledString{4}` and `spring{4,0.4}` on `line([0,0],[400,0],200,{jitter:3,seed:7})`: the mean `|y|` of the output is less than 0.6× the raw mean `|y|`.
  - With `catchUp:true`, the last output's x and y equal the last raw sample's, for every method.
  - `pulledString{length:10}` with `catchUp:false`: the last output is 9.9–10.1 units from the last raw sample.
  - A single-sample input returns 1 identical sample for every method. An empty input returns `[]`.
  - Output `t` never decreases.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `stabilise` and the per-method functions.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(engine): stabilisers`.

---

### Task 3: Pressure curve, pressure smoothing, widths

**Files:** Create `src/engine/pressure.ts`. Test: `src/engine/pressure.test.ts`.

**Interfaces:**
- Consumes: `RawSample`, `StrokePoint`, `SPEED_REF`.
- Produces:
```ts
export type Curve = [x1: number, y1: number, x2: number, y2: number]; // CSS cubic-bezier control points, x in 0..1
export const LINEAR: Curve = [1/3, 1/3, 2/3, 2/3];
export interface PressureConfig { curve: Curve; smoothing: number; minWidthRatio: number; speedInfluence: number } // smoothing 0..1, minWidthRatio 0..1, speedInfluence -1..1
export function applyCurve(p: number, c: Curve): number;           // solve x(u)=p by bisection (30 iters), return y(u), clamped 0..1
export function smoothPressure(s: RawSample[], amount: number): RawSample[]; // EMA, alpha = 1 - amount*0.9; amount 0 = identity
export function computeWidths(pts: RawSample[], size: number, cfg: PressureConfig): StrokePoint[];
```
Width formula:
```
speed_i = EMA(alpha 0.2) of dist(i-1,i) / max(1, t_i - t_{i-1})   (speed_0 = 0)
w = size * (minWidthRatio + (1-minWidthRatio) * applyCurve(p, curve))
       * (1 - speedInfluence * clamp(speed/SPEED_REF, 0, 1))
w = clamp(w, 0.05*size, 2*size)
```

- [ ] **Step 1: Write failing tests:**
  - `applyCurve(x, LINEAR)` is within 1e-3 of x for x in {0, 0.25, 0.5, 1}. `applyCurve(0.5, [0,1,0,1]) > 0.8`.
  - `applyCurve` is non-decreasing over 0..1 in steps of 0.01 for `[0.6,0,0.8,1]`.
  - `computeWidths` on a slow line with p=1 and linear curve gives every `w === size`.
  - **Review focus 3:** p=0 with `minWidthRatio:0` gives `w === 0.05*size`, and p=0 with `minWidthRatio:0.5` gives `w === 0.5*size`. Never 0 or NaN.
  - `speedInfluence:1` makes a fast line (dtMs 0.5, length 400) thinner than the same line at dtMs 20. `speedInfluence:-1` makes it thicker.
  - `smoothPressure(s, 0)` deep-equals `s`. `smoothPressure` on alternating p 0/1 with amount 0.8 has max−min under 0.5 after the 10th sample.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(engine): pressure curve and widths`.

---

### Task 4: Geometry — spline, resample, taper

**Files:** Create `src/engine/geometry.ts`. Test: `src/engine/geometry.test.ts`.

**Interfaces:**
- Consumes: `RawSample`, `StrokePoint`, `dedupe`, `cumulativeLengths`, `lerpSample`, `RESAMPLE_SPACING`.
- Produces:
```ts
export function catmullRom(pts: RawSample[], spacing: number): RawSample[]; // centripetal (alpha 0.5); passes through every input point; segment i subdivided into ceil(chord/(spacing/2)) parts; p,t lerped
export function resample(pts: RawSample[], spacing: number): RawSample[];   // evenly spaced by arc length; keeps first and last point exactly
export interface TaperConfig { start: number; end: number }                 // page units
export function taper(pts: StrokePoint[], cfg: TaperConfig): StrokePoint[];
```
- `catmullRom` dedupes its input first. For 1 point it returns that point; for 2 points, a straight resampled line. End tangents use mirrored phantom points.
- `taper`: with `L` the total length, if `start + end > L`, scale both down by `L/(start+end)`. The factor is `0.1 + 0.9*easeOutQuad(min(1, s/start))` at the start and the same with `(L-s)/end` at the end; the two multiply. A length of 0 means no taper on that end.

- [ ] **Step 1: Write failing tests:**
  - `catmullRom` output contains every deduped input point (within 1e-9) in order.
  - `resample(line 0→100, 1)` has 101 points, every gap within 1e-6 of 1, and keeps the first and last points.
  - **Review focus 1:** `catmullRom` on `[A]` and on `[A,A,A]` returns exactly 1 point, with no NaN.
  - **Review focus 2:** `catmullRom` on `[A,B,B,B,C]` contains no NaN.
  - `taper` with `{start:10,end:10}` on a 100-unit line: the first point has w = 0.1×base, points at s ≥ 10 and ≤ 90 keep base width, and the last point has w = 0.1×base.
  - `taper` on a 4-unit line with `{start:10,end:10}`: the middle point has w > 0.5×base and no w is 0.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(engine): spline, resample, taper`.

---

### Task 5: Cleanup on lift — RDP + Schneider curve fit

**Files:** Create `src/engine/cleanup.ts`. Test: `src/engine/cleanup.test.ts`.

**Interfaces:**
- Consumes: `RawSample`, `cumulativeLengths`, `lerpSample`, `dedupe`.
- Produces:
```ts
export function rdp(pts: RawSample[], epsilon: number): RawSample[];
export interface Bezier { p0: {x:number;y:number}; p1: {x:number;y:number}; p2: {x:number;y:number}; p3: {x:number;y:number} }
export function fitCurves(pts: {x:number;y:number}[], maxError: number): Bezier[]; // Schneider, "An Algorithm for Automatically Fitting Digitized Curves", Graphics Gems 1990; chord-length param, 4 Newton reparam iterations, split at max-error point
export function cleanup(pts: RawSample[], strength: number, size: number): RawSample[];
```
`cleanup`: strength 0 returns a copy. Otherwise `eps = strength*size*0.5` for RDP, `maxError = strength*size*2` for the fit. Sample the beziers every `RESAMPLE_SPACING`. Each output sample gets its `p` and `t` by normalised arc-length position: the sample at fraction f takes the p and t of the original polyline at fraction f.

- [ ] **Step 1: Write failing tests:**
  - `rdp` on a jittered (±0.5) straight line with epsilon 1 returns 2 points.
  - `fitCurves` on 100 points of a quarter circle (radius 100) with maxError 1 returns 1–2 beziers, and every input point is within 1.5 of the curve (checked by dense sampling).
  - `cleanup(s, 0, 3)` deep-equals `s`.
  - `cleanup` keeps the first and last x/y within 1e-6, and p and t never go outside the input's min/max.
  - `cleanup` on 1 and 2 samples returns them unchanged.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(engine): stroke cleanup`.

---

### Task 6: Pipeline, preset type, fixtures, performance

**Files:** Create `src/pens/types.ts`, `src/engine/pipeline.ts`, `src/engine/fixtures/synthetic-wave.json` (generate once with `wave(600,{jitter:1.5,seed:3})` and commit). Test: `src/engine/pipeline.test.ts`.

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces:
```ts
// pens/types.ts
export type RendererKind = 'outline' | 'nib' | 'stamp' | 'marker';
export interface PenPreset {
  id: string; name: string; builtin: boolean; renderer: RendererKind;
  color: string; size: number; opacity: number;           // #rrggbb, page units, 0..1
  stabiliser: StabiliserConfig; pressure: PressureConfig; taper: TaperConfig;
  cleanup: { strength: number };                           // 0..1
  nib: { angle: number; ratio: number };                   // degrees, 0.05..1 (used by 'nib')
  stamp: { spacing: number; jitter: number; grain: number }; // spacing × width, 0..1, 0..1 (used by 'stamp')
  blend: 'source-over' | 'multiply';
}
// engine/pipeline.ts
export function buildStroke(raw: RawSample[], pen: PenPreset, opts: { final: boolean }): StrokeGeometry;
```
Order: `stabilise` → (`final` only) `cleanup` → `smoothPressure` → `catmullRom` → `resample(RESAMPLE_SPACING)` → `computeWidths` → `taper` → bbox, padded by max w/2. Empty raw gives `{points:[], bbox:{0,0,0,0}}`.

- [ ] **Step 1: Write failing tests** (use a test helper `rawPen()` that returns a preset with stabiliser none, cleanup 0, taper 0/0, LINEAR curve, minWidthRatio 1, speedInfluence 0):
  - **Smoothing removable:** with `rawPen()`, every raw sample of a jittered line is within `RESAMPLE_SPACING` of some output point.
  - **Review focus 1:** a single sample gives 1 point with w > 0 and a finite bbox.
  - The bbox contains every point ± w/2.
  - `final:true` with cleanup 0.8 gives fewer direction changes (sign changes of the cross product) on `synthetic-wave.json` than cleanup 0.
  - For each fixture file in `src/engine/fixtures/`, `buildStroke` returns no NaN in any field.
  - **Performance:** on `wave(2000)` with a gaussian+cleanup-1 preset, the median of 5 runs is under 16 ms with `final:true` and under 4 ms with `final:false`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(engine): stroke pipeline`.

---

### Task 7: Outline renderer geometry (round/flat caps, hairpins, nib)

**Files:** Create `src/render/outline.ts`. Test: `src/render/outline.test.ts`.

**Interfaces:**
- Consumes: `StrokePoint`, `dedupe`.
- Produces:
```ts
export type Polygon = number[];                         // flat [x0,y0,x1,y1,...], closed implicitly
export function applyNib(pts: StrokePoint[], nib: { angle: number; ratio: number }): StrokePoint[]; // w *= ratio + (1-ratio)*|sin(dir - angle)|, dir from neighbours
export function outline(pts: StrokePoint[], cap: 'round' | 'flat'): Polygon[];
```
`outline`:
- Dedupe the points.
- Split into runs wherever the direction turns by more than 90° between consecutive segments. Each run is outlined separately with both caps, so the union is drawn with nonzero fill.
- The left/right offset is ±w/2 along the normal of `(next − prev)`.
- A round cap is a semicircle of 8 segments. A flat cap squares off at the endpoint.
- One point gives a 16-gon circle of radius max(w/2, 0.5).

- [ ] **Step 1: Write failing tests** (with a point-in-polygon helper in the test file):
  - A straight 100-unit stroke with w=4 gives 1 polygon; its bbox spans x −2..102 for round caps and 0..100 for flat caps, and y −2..2.
  - **Review focus 1:** a single point gives 1 polygon of 32 numbers, and the centre is inside it.
  - **Review focus 2:** a stroke with 5 duplicate points in the middle has no NaN and no vertex more than w from the centreline.
  - **Review focus 4:** `hairpin(100)` gives ≥ 2 polygons, and every centreline point is inside at least one of them.
  - `applyNib` with angle 0 and ratio 0.2: a horizontal stroke's w is 0.2×base and a vertical stroke's w is base.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(render): outline geometry`.

---

### Task 8: Stamp placement + canvas painter

**Files:** Create `src/render/stamp.ts`, `src/render/draw.ts`. Test: `src/render/stamp.test.ts`.

**Interfaces:**
- Consumes: `StrokeGeometry`, `PenPreset`, `outline`, `applyNib`, `mulberry32`.
- Produces:
```ts
// stamp.ts
export interface Stamp { x: number; y: number; r: number; alpha: number }
export function placeStamps(pts: StrokePoint[], cfg: { spacing: number; jitter: number }, opacity: number, seed: number): Stamp[];
// step = max(0.25, spacing*w) along arc length; offset = jitter*w*(rand-0.5)*2 in x and y; r = w/2; alpha = opacity*(0.3+0.7*p)
// draw.ts (DOM)
export function drawStroke(ctx: CanvasRenderingContext2D, g: StrokeGeometry, pen: PenPreset, seed: number): void;
```
How `drawStroke` handles each renderer:
- `outline`: `outline(points,'round')`, all polygons in one `Path2D`, filled nonzero.
- `nib`: the same, after `applyNib`.
- `marker`: `outline(points,'flat')` in one `Path2D` with `globalAlpha = opacity` and `globalCompositeOperation = pen.blend`, so self-overlaps stay one uniform tint.
- `stamp`: each stamp is a circle filled with a grain `CanvasPattern`. The pattern is a 64×64 noise tile generated once per grain value from `mulberry32(1)` and cached in a module-level Map.

Save and restore the ctx state around each stroke.

- [ ] **Step 1: Write failing tests** for `placeStamps`:
  - The same seed gives deep-equal output.
  - A 100-unit line with w=4 and spacing 0.5 gives 49–52 stamps.
  - jitter 0 puts every stamp on the centreline (|y| < 1e-9).
  - A single point gives ≥ 1 stamp.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement both files. `draw.ts` has no unit tests; it is checked visually in Task 11.
- [ ] **Step 4:** Run → PASS. Run `npm run check` → 0 errors.
- [ ] **Step 5:** Commit `feat(render): stamps and canvas painter`.

---

### Task 9: Built-in presets, parsing, preset store

**Files:** Create `src/pens/builtins.ts`, `src/pens/parse.ts`, `src/pens/store.ts`. Test: `src/pens/pens.test.ts`.

**Interfaces:**
- Consumes: `PenPreset`, `LINEAR`.
- Produces:
```ts
export const BUILTINS: readonly PenPreset[];          // ids prefixed 'builtin:'
export function parsePresets(json: unknown): PenPreset[]; // drops entries without a valid renderer; fills missing fields from the built-in with the same renderer; clamps numbers to the ranges in PenPreset comments; forces builtin:false; never throws
export interface PresetStore {
  list(): PenPreset[];                                  // built-ins first, then user presets in insertion order
  get(id: string): PenPreset | undefined;
  duplicate(id: string, name: string): PenPreset;       // new id = 'user:' + crypto.randomUUID()
  update(p: PenPreset): void;                           // throws on builtin ids
  rename(id: string, name: string): void;               // throws on builtin ids
  remove(id: string): void;                             // throws on builtin ids
  serialize(): string;                                  // JSON array of user presets only
}
export function createPresetStore(saved: string | null): PresetStore;  // invalid JSON → empty user list
```
Built-in values (sizes in page units; curves are CSS cubic-bezier; stabiliser `catchUp: true` for all; `blend: 'source-over'` unless noted; `nib`/`stamp` default `{angle:40,ratio:0.25}` / `{spacing:0.3,jitter:0.15,grain:0.6}` where unused):

| name | renderer | color | size | opacity | stabiliser | curve | minW | speed | smooth | taper s/e | cleanup | extra |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Ballpoint | outline | #1b2a4a | 2.6 | 1 | oneEuro 1.2/0.02 | [.3,.4,.7,.9] | 0.55 | 0.15 | 0.3 | 3/4 | 0 | |
| Fineliner | outline | #111111 | 2.2 | 1 | oneEuro 1.0/0.02 | LINEAR | 0.9 | 0 | 0.2 | 0/0 | 0 | |
| Fountain | nib | #1d3d8f | 4.5 | 1 | gaussian 2 | [.4,.2,.7,1] | 0.4 | 0.2 | 0.4 | 2/8 | 0 | nib 40°/0.25 |
| Brush pen | outline | #000000 | 8 | 1 | spring 3/0.35 | [.6,0,.8,1] | 0.05 | 0.4 | 0.5 | 10/25 | 0 | |
| Pencil | stamp | #333333 | 2.4 | 0.85 | oneEuro 1.5/0.01 | LINEAR | 0.7 | 0 | 0.3 | 0/2 | 0 | stamp .3/.15/.6 |
| Marker | marker | #e0662a | 9 | 0.9 | pulledString 3 | LINEAR | 1 | 0 | 0 | 0/0 | 0 | |
| Highlighter | marker | #ffe14d | 18 | 0.45 | pulledString 6 | LINEAR | 1 | 0 | 0 | 0/0 | 0.5 | blend multiply |

- [ ] **Step 1: Write failing tests:**
  - `BUILTINS` has 7 entries, unique ids, all `builtin:true`, and each passes `parsePresets` without changing (once builtin is forced back to true).
  - **Review focus 5:** `createPresetStore('not json')`, `createPresetStore('{"x":1}')` and `createPresetStore('[{"renderer":"laser"}]')` each `list()` exactly the 7 built-ins.
  - `parsePresets([{renderer:'outline', size: 999}])` gives 1 preset whose size is clamped to 100 and whose other fields come from Ballpoint.
  - `duplicate` → `rename` → `update` → `serialize` → `createPresetStore(json)` round-trips the user preset.
  - `update`, `rename` and `remove` on a built-in id throw.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Clamp ranges: size 0.5..100, opacity 0.05..1, all 0..1 fields to 0..1, speedInfluence −1..1, sigma 0.5..10, minCutoff 0.05..10, beta 0..1, length 0..30, mass 1..20, drag 0..1, taper 0..200, nib ratio 0.05..1.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(pens): built-in presets and store`.

---

### Task 10: Pointer capture

**Files:** Create `src/input/capture.ts`. No unit test (DOM). It is checked in Task 11.

**Interfaces – Produces:**
```ts
export interface CaptureHandlers {
  onStart(s: RawSample): void;
  onMove(samples: RawSample[], predicted: RawSample[]): void;
  onEnd(): void;
  onCancel(): void;
}
export function attachPenCapture(
  el: HTMLElement,
  toPage: (clientX: number, clientY: number) => { x: number; y: number },
  h: CaptureHandlers,
): () => void;  // returns detach
```
- Accept `pointerType` 'pen' and 'mouse' and ignore 'touch'. Only the primary button counts (`button === 0` on down).
- Mouse pressure is fixed at 0.5. Pen pressure is passed through as reported.
- Use `getCoalescedEvents()` for samples and `getPredictedEvents()` for predictions, each falling back to `[]`/`[e]`.
- `t = e.timeStamp`. Call `setPointerCapture` on down. `pointercancel` → `onCancel`.
- On attach, set `el.style.touchAction = 'none'` and prevent `contextmenu`.

- [ ] **Step 1:** Implement.
- [ ] **Step 2:** `npm run check` → 0 errors.
- [ ] **Step 3:** Commit `feat(input): pen capture`.

---

### Task 11: Pen Lab UI

**Files:** Create `src/ui/penLab/PenLab.svelte`, `PresetList.svelte`, `PenControls.svelte`, `CurveEditor.svelte`, `TestStrip.svelte`. Modify `src/App.svelte` to render `<PenLab />` full-window.

**Interfaces – Consumes:** `createPresetStore`, `buildStroke`, `drawStroke`, `attachPenCapture`, `PenPreset`, `Curve`.

Layout (three columns, the test strip at the top of the middle column):
```
+-------------+------------------------------------------+------------------+
| Presets     | TEST STRIP (ruled, 1600 units wide,      | Basics           |
|  Ballpoint  |  ~5 lines tall; two stacked canvases)    |  colour/size/opa |
|  Fineliner  |                                          | Stabiliser       |
|  ...        | [Replay last] [Clear] [Copy strokes JSON]|  method + params |
|  My pen *   |                                          |  catch-up toggle |
| [Duplicate] |  last stroke: N samples, M points,       | Pressure         |
| [Rename]    |  build X ms, Y reports/s                 |  curve editor    |
| [Delete]    |                                          |  min w, speed,   |
+-------------+------------------------------------------+  smoothing       |
                                                         | Taper  Cleanup   |
                                                         | Nib / Stamp /    |
                                                         |  Blend (by type) |
                                                         +------------------+
```
Behaviour:
- Selecting a preset makes it active for the strip. For built-ins the controls are disabled, with a banner reading "Built-in pen — Duplicate to edit".
- Every control change calls `store.update`, saves `store.serialize()` to `localStorage['pcnotes.pens']`, and re-renders every stroke on the strip from its raw samples with the new settings.
- Strip strokes keep `{raw, presetId?}`. They are always rendered with the currently selected preset, so the strip compares settings.
- While drawing, the top canvas (`desynchronized: true`) is redrawn every `onMove` with `buildStroke(raw.concat(predicted), pen, {final:false})`. On end, build with `final:true` and draw to the bottom canvas.
- **Replay last** animates the last stroke on the top canvas at its real timing: it rebuilds with `final:false` as samples arrive, then shows the final version, so stabiliser lag and the lift-time cleanup are visible.
- **Copy strokes JSON** copies `RawSample[][]` to the clipboard. These become real-tablet test fixtures in `src/engine/fixtures/`.
- `CurveEditor` is a 160×160 SVG with the two draggable control points clamped to 0..1 in x. It shows a live dot at the last sample's raw→curved pressure.
- The stat line shows samples, output points, `buildStroke` time for the last final build, and reports/s.

- [ ] **Step 1:** Implement the components.
- [ ] **Step 2:** `npm run check` → 0 errors. `npm test` → all pass.
- [ ] **Step 3: Visual check.** Run `npm run dev`. Open `http://localhost:1420` with the chrome-devtools MCP tools. Dispatch synthetic pen `PointerEvent`s (as in the spike check) to draw a wave and a hairpin with each of the 7 built-ins, and screenshot each. Each pen must look distinct and match its description (fountain thick/thin by direction, pencil grainy, highlighter translucent and uniform where it overlaps itself). Then duplicate Ballpoint, change the stabiliser to pulledString 10, and confirm the strip re-renders visibly smoother. Then reload the page and confirm the custom pen persists. No console errors.
- [ ] **Step 4:** Run `npm run tauri dev` once and confirm the Pen Lab opens in the desktop window.
- [ ] **Step 5:** Commit `feat(ui): Pen Lab`.

---

## Left to the user (needs the real tablet)

- Write with each preset in the Pen Lab and tune the built-in values to taste.
- Press **Copy strokes JSON** after writing a few words and save the result as `src/engine/fixtures/real-*.json`; the fixture test in Task 6 picks them up automatically.
