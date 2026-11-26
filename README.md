# pcnotes

A handwriting notebook for Windows built around a screenless pen tablet (Gaomon S620). You write into a magnified strip at the bottom of the screen while the page sits at normal size above it, so a small pad can fill a whole page. Notes are organised as **courses** that hold **pages**. Each page is one endless sheet.

Every stroke keeps the raw pen samples (position, pressure, time) plus a copy of the pen it was written with. Smoothing, width and shape are worked out from those samples whenever the stroke is drawn, so any stroke can be redrawn with a different pen later.

## Running it

Requires Node 24+, Rust (stable), and WebView2 (already on Windows 11).

```sh
npm install
npm run tauri dev      # the app, with hot reload
npm run tauri build    # an installer in src-tauri/target/release/bundle
```

`npm run dev` runs the UI alone in a browser. Notes are then kept in the browser's localStorage, not in files (development only).

Checks:

```sh
npm test               # Vitest: engine, page model, library, storage
npm run check          # svelte-check / TypeScript
cd src-tauri && cargo test   # path checks and atomic writes
```

## Your notes folder

On first start, pcnotes asks for a folder (for example, `Documents\pcnotes`). Everything lives there, so backing up that folder backs up all your notes. You can switch folders later in **Settings → Notes**. Switching copies nothing.

```
pcnotes.json                     course order
pens.json, settings.json         your pens and settings
courses/<id>/course.json         course name, page titles and order
courses/<id>/pages/<id>.json     a page: raw samples + pen per stroke
trash/                           deleted courses and pages; unreadable files set aside
```

Files are named by id, so renaming never touches them. Each save goes to a temporary file first, which is flushed to disk and then renamed over the real one. A crash or power cut can't leave a half-written page. If a course or page file is missing or can't be read, pcnotes repairs the course list on the next start instead of losing pages, and moves the unreadable file into `trash/`. To restore a deleted page, move its file from `trash/` back into a course's `pages/` folder. It reappears as "Recovered page".

## Tablet driver setup (Gaomon S620)

In the Gaomon driver:

1. **Turn on Windows Ink.** Without it, pressure doesn't reach the app.
2. **Map the working area to the whole screen** and keep its proportions. On a 16:10 screen the pad (1.625:1) fits with almost no stretching, so circles stay round.
3. **Map the buttons to keys.** The tablet keys and pen buttons each send a single key press, so anything you put on them works as a toggle. "Hold" actions (such as Alt to pan) only work from a real keyboard. Suggested mapping:

| Button | Key | Action |
|---|---|---|
| K1 | `Ctrl+Z` | Undo |
| K2 | `Space` | Advance the strip |
| K3 | `Enter` | Next line |
| K4 | `M` | Strip ↔ whole page |
| Pen, lower button | `X` | Eraser on/off |
| Pen, upper button | `L` | Lasso on/off |

## Keys

Every action can be rebound in **Settings → Keys & buttons**. Defaults:

| Action | Keys |
|---|---|
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y`, `Ctrl+Shift+Z` |
| Advance the strip / Next line | `Space` / `Enter` |
| Strip ↔ whole page | `M` |
| Move the strip | `W A S D` or the arrow keys |
| Zoom the strip in / out | `Q`, `+` / `E`, `-` |
| Pan with the pen (hold) | `Alt` |
| Pick tool 1–9 from the margin | `1`–`9` |
| Show tools | `T` |
| Eraser / Lasso | `X` / `L` |
| Apply the current pen to the selection | `R` |
| Delete the selection | `Delete`, `Backspace` |
| Library | `O` |
| Pen Lab | `P` |
| Settings | `Ctrl+,` |
| Close a panel, clear a selection | `Esc` |

## Redrawing strokes with another pen

Lasso some strokes, pick the pen you want from the margin (with a selection, picking a pen doesn't drop the selection), then press `R` or use the **Apply** button by the selection. The strokes are redrawn from their raw samples with that pen's smoothing, pressure curve, colour and size. `Ctrl+Z` undoes it. To try out settings first, tune the pen in the **Pen Lab** (`P`), then apply it.

## Layout of the code

```
src/engine/     stroke pipeline: stabilisers, pressure, spline, taper, cleanup (no DOM)
src/render/     outline, nib, stamp and marker renderers; prepared-stroke cache
src/pens/       pen presets, built-ins, parsing
src/doc/        page model with undo/redo, page file format, hit-testing
src/notes/      notes folder: store interface, library (courses/pages), setup and import
src/view/       strip and whole-page mapping, zoom box, gestures, keys
src/ui/         Svelte UI: notebook, library, Pen Lab, settings
src-tauri/      Rust: notes folder commands (path-checked, atomic writes)
docs/superpowers/   design specs and implementation plans
```
