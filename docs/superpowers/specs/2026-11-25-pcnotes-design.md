# pcnotes — handwritten notes app for the Gaomon S620

## Context

You have a Gaomon S620: a 6.5×4 in pen tablet with **no screen**, 8192 pressure levels, 266 reports/s, 4 tablet buttons, 2 pen buttons, Windows Ink support. You want your own notebook app for longhand notes on this Windows 11 PC, as a fun project you fully control.

What you decided:
- **Use:** handwritten notes, page after page.
- **Why:** complete control over features + fun project.
- **Devices:** this PC only. Local files, no accounts, no server.
- **Tech:** TypeScript + HTML canvas in a Tauri desktop app.
- **Focus:** a very sophisticated, customizable stroke-smoothing algorithm, and deep pen customization with multiple pen types and styles.
- **Writing feel (whole page vs zoom-box strip):** undecided — try both in a throwaway prototype first.

`D:\Projects\pcnotes` is empty except `manual/`. Not a git repo yet. Installed: Node 24, npm 11, Rust 1.100, WebView2 158. Missing: Tauri CLI (comes with the scaffold).

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| TypeScript + canvas + Tauri | Most control, instant reload, ink engine written by hand | **Chosen** |
| C# + WPF `InkCanvas` | Free Microsoft ink engine, but its smoothing is a black box | Rejected — conflicts with "customizable smoothing" |
| Python + Qt | Easy to edit, slow on heavy pages | Rejected |

## Goals / non-goals

**Goals (v1)**
- Pen engine where every smoothing stage is swappable and tunable.
- 7 pen types, each an editable preset; a "Pen Lab" to tune and save your own.
- Notebooks → pages, endless ruled page, eraser, lasso, undo/redo, auto-save.
- Every action has a keyboard shortcut (for the tablet and pen buttons).

**Not in v1** (add later): sync, export to PDF/PNG, paper styles, text boxes, shape straightening, handwriting recognition, PDF markup.

**Would count as failure:** visible lag between pen and ink; smoothing that changes your handwriting in ways you can't turn off; notes lost on crash.

## My calls (not yet discussed — change any of them)

- **UI framework: Svelte 5 + Vite.** Good fit for a slider-heavy settings panel; the engine has no framework dependency, so this is replaceable.
- **Raw pen data is stored, not the smoothed result.** Each stroke keeps its raw samples plus the pen settings used. Old strokes can be re-smoothed with new settings at any time.
- **Endless scrolling page** rather than fixed A4 sheets (a tall sheet fits a wide pad badly).
- **Pen types:** ballpoint, fineliner, fountain pen, brush pen, pencil, marker, highlighter.
- **Tests:** Vitest on the engine, written test-first.

## Design

### Stroke pipeline (`src/engine/`, pure TypeScript, no DOM)

Each stage is a pure function with its own parameters, all held in the pen preset.

1. **Capture** — pointer events with `getCoalescedEvents()` so no tablet reports are dropped. Raw sample = `{x, y, pressure, t}` in page coordinates. `getPredictedEvents()` extends the live preview only; predictions are never stored.
2. **Position stabiliser** — pick one per pen:
   - none
   - One Euro filter (`minCutoff`, `beta`) — light smoothing when fast, heavy when slow
   - Gaussian moving window (`window`)
   - pulled string / lazy nib (`stringLength`)
   - spring-mass (`mass`, `drag`)
   - plus "catch up on lift" so the stroke ends where the pen ended
3. **Pressure** — editable pressure curve, pressure smoothing, speed-to-width influence, min/max width.
4. **Geometry** — resample to even spacing, centripetal Catmull-Rom spline, start/end taper lengths.
5. **Cleanup on lift (optional)** — Ramer-Douglas-Peucker simplify + Schneider curve fit, with a strength slider. Off = stroke stays exactly as drawn.
6. **Renderer** — set by pen type (`src/render/`):
   - `outline`: variable-width filled polygon → ballpoint, fineliner, brush pen
   - `nib`: width depends on stroke direction vs nib angle → fountain pen
   - `stamp`: textured stamps along the path, grain + jitter + pressure opacity → pencil
   - `marker`: flat cap, uniform opacity across self-overlaps, multiply blend → marker, highlighter

### Pen presets and Pen Lab (`src/pens/`, `src/ui/penLab/`)

- A preset is one JSON object: renderer, colour, size, opacity, stabiliser + params, pressure curve, taper, cleanup.
- Pen Lab: sliders and a pressure-curve editor, a test strip, and "replay last stroke with these settings" (possible because raw data is kept).
- Duplicate, rename, save, delete presets. Built-ins are read-only templates. Stored in `pens.json` in the notes folder.

### Input mapping (keeps the writing-feel decision open)

`InputMapper` turns a screen point into a page point. Whole-page mode and zoom-box mode are two mappers; nothing else in the app knows which is active.

### Drawing surface

- Two stacked canvases: committed strokes below, live stroke above (`desynchronized: true` for low latency).
- Each committed stroke caches its `Path2D` and bounding box; only strokes in view are redrawn.
- `touch-action: none` and suppressed context menu so Windows pen gestures don't interfere.

### Document and storage (`src/doc/`)

- Notes folder (you pick it) → `notebook/` folders → one JSON file per page; samples as compact number arrays.
- Auto-save shortly after each change, written to a temp file then renamed, so a crash can't corrupt a page.
- Undo/redo as a command history per page.

### Layout

```
+--------+---------------------------------------+
| Maths  | [pen presets...] [eraser][lasso] [Lab]|
|  p1    |---------------------------------------|
|  p2 •  |  ~~~~ ~~~ ~~~~~~ ~~                   |
| Journal|  ____________________________________ |
| + new  |  ____________________________________ |
+--------+---------------------------------------+
```
Sidebar hides in fullscreen (F11) so the pad lines up with the page.

## Build order

**0. Setup** — `git init`; scaffold Tauri 2 + Svelte + TypeScript (`npm create tauri-app`); add Vitest; save this design to `docs/superpowers/specs/2026-11-25-pcnotes-design.md`.

**1. Throwaway prototype (`spike/`)** — one bare page with basic pressure strokes and a toggle between whole-page and zoom-box. It also confirms pressure reaches the app and shows the real report rate. **You try it with the tablet and pick the writing feel.** The spike code is then deleted.

**2. Pen engine + Pen Lab** — the main work. Test-first, stage by stage: stabilisers → pressure → geometry → cleanup → four renderers → presets → Pen Lab UI. Record a few real strokes from your tablet as test fixtures.

**3. Notebook app** — document model, endless ruled page, scroll/zoom, the chosen input mapper, stroke eraser, lasso select/move, undo/redo, shortcuts.

**4. Storage** — notes-folder picker, page files, auto-save, sidebar for notebooks and pages.

**5. Finish** — re-smooth existing strokes with a different preset, performance pass on a long page, driver setup notes in a README.

Steps 2–5 each get a detailed task plan when reached (via the `writing-plans` skill), since step 1's result changes step 3.

## Tablet driver setup (one-time, by you)

- Enable **Windows Ink** in the Gaomon driver (needed for pressure).
- Set the working area to match your monitor's shape so circles stay round.
- Map the 4 tablet buttons and 2 pen buttons to the app's shortcuts (suggested: pen, eraser, undo, next pen).

## Verification

- `npm test` — engine unit tests: each stabiliser, pressure curve, resampling, outline generation, save/load round-trip, and recorded-stroke fixtures.
- `npm run tauri dev` — app starts; I check rendering by replaying recorded strokes and taking screenshots.
- **With the tablet (you):** pressure changes line width; no visible lag at fast writing; each pen type looks distinct; changing a slider in Pen Lab changes the replayed stroke; kill the app mid-note and confirm the page reopens intact; tablet buttons trigger their shortcuts.

## Decisions after step 2 (2026-11-25)

- **Writing mode:** zoom box is the default; a key (`M`) toggles to whole page and back. The choice is remembered.
- **Tablet buttons** send a single key press (no separate key-down/up), so every button action is a toggle, never "hold".
- **Display:** 2560×1600 (16:10). The pad (1.625:1) maps to the full screen with almost no distortion, so the zoom box always has the window's shape.
- **Pages:** one page per day. Opening the app shows today's page; the page file is created on the first stroke. Older days are read and written the same way.
- **Suggested button mapping** (set in the Gaomon driver): K1 `Ctrl+Z` undo · K2 `Space` advance box / scroll · K3 `Enter` next line · K4 `M` toggle mode · pen lower `E` eraser toggle · pen upper `L` lasso toggle. Keyboard extras: `Ctrl+Y` redo, `1`–`9` pens, `P` Pen Lab, `+`/`-` box zoom, arrows move the box, `Delete` removes a selection, `Esc` cancels.
