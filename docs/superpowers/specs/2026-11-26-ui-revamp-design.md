# pcnotes UI revamp: calm writing screen, cartoon tools, settings

## Why

The current screen feels like a test UI: a status bar in zoom mode, a plain row of buttons in whole-page mode, and fixed keys. You want a writing screen where almost everything is collapsed or hidden so it doesn't distract, a much smaller magnified writing area, tools drawn as little cartoons of the real thing (like Apple's PencilKit tool picker) that show their colour and size, and a real Settings screen, including rebindable keys.

Success: you sit down, write line after line in the strip without anything on screen competing for attention, switch tools without hunting, and can change paper, keys and tools without touching code.

## Goals

1. **Strip writing (GoodNotes-style).** The page fills the screen at normal size. A wide, short magnified strip across the bottom is where you write.
2. **Tool margin.** Pinned tools lie sideways in the dark left margin, tips pointing at the page, collapsed to the current tool while you write.
3. **Cartoon tool icons** drawn from each pen's type, ink colour and size.
4. **Settings screen** with Tools (pin/unpin, reorder, quick colour and size), Paper, Writing, Keys & buttons, Appearance.
5. **Rebindable keys** for every action, including the tablet and pen buttons (which arrive as key presses).

## Non-goals (this round)

- Notebooks, a page list, browsing past days, choosing a notes folder. The app stays on today's page, stored as now (localStorage).
- The quick ring at the nib from the old wireframes.
- Pen engine changes. Pen Lab keeps its behaviour and gets a visual restyle only.
- Export, partial eraser, text, shapes.

## Anti-goals (failure even if it works)

- Anything moving, blinking or popping up on screen while you are writing.
- Handwriting distorted by the strip mapping (x and y must always scale equally).
- Ink lost or cut: a stroke that starts in the strip and runs past its edge keeps going.
- Keys typing into text fields, or firing actions while you type a name.
- A settings change that can lose or corrupt notes.
- The "not saved" warning hidden by the calmer UI. It must stay visible when saving fails.

## Constraints

- Screen 2560×1600 (16:10). The Gaomon S620 pad (1.625:1) maps onto the whole screen in the driver. Pen positions arrive in whole CSS pixels.
- Tablet keys and pen buttons send a single key press, never separate down/up, so anything bound to them is a toggle. "Hold" actions only work from a real keyboard.
- Tauri 2 + WebView2, Svelte 5, TypeScript. Builds on the existing code: engine (`src/engine/`), page model and autosave (`src/doc/`, `src/ui/autosave.ts`), gesture router and capture (`src/view/gesture.ts`, `src/input/capture.ts`), stroke cache and `PageView`.
- All existing tests keep passing. Pure logic is written test-first (Vitest), as in earlier steps.
- The repo uses CRLF line endings.

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| **A. Rebuild the screen around the parts that work.** Keep engine, page data, autosave, eraser/lasso and pen handling; replace what is on screen; add one settings store; turn keys into a data-driven action table. | Least risk; nothing you rely on is rewritten. | **Chosen** (your call: "proceed") |
| B. Same, plus a ready-made UI kit for settings controls | Faster settings forms, but generic-looking next to custom cartoon tools; a dependency for about a dozen controls | Rejected |
| C. Rewrite the app screen from scratch | Clean slate, but throws away tested pen handling (finishing strokes on mode switch, tool latching) where subtle bugs come back | Rejected |

## Design

### 1. Writing screen (strip mode, the default)

```
 ┌──────┬──────────────────────────────────────┬──────┐
 │ ✎    │  ~~~ ~~ ~~~~ ~~~                     │      │
 │      │  ~~ ~~~ [▭▭▭ red frame ▭▭▭]          │      │
 │      │  (page column, normal size, ruled)   │      │
 │ ⚙    │                                      │      │
 │ ┌────┴──────────────────────────────────────┴────┐ │
 │ │  ~~ ~~~ ~~  (magnified strip)               ░░ │ │
 │ └────────────────────────────────────────────────┘ │
 └────────────────────────────────────────────────────┘
```

**Decided by you:**
- The page fills the screen at normal size; a red frame on the page shows what the strip shows.
- A wide, short strip across the bottom is where you write (option C of the mockups).
- To keep handwriting undistorted, only the band of the pad that lines up with the strip on screen writes.

**How it works (my calls):**
- **Input mapping.** The strip's screen rectangle maps uniformly onto the page region it shows (the "box"), so the box always has the strip's aspect ratio. Pen-down inside the strip starts a stroke; once started, a stroke keeps mapping through the strip transform even if the pen leaves the strip, until it lifts. This replaces today's "whole window maps to the box".
- **Box size.** Set by "lines visible in the strip" (default 1.6 lines, range 1.2–3). Box height = lines × line spacing; box width = box height × strip aspect. Strip height on screen is a separate setting (default 22% of window height). Together they set the magnification. The Settings value is what each new day starts with; Q/E change the zoom for today only, saved with today's box as now (`pcnotes.view.box.<date>`).
- **Where the writing line sits.** The line you are writing on has its baseline (the rule below it) at about 75% of the strip's height, leaving room below for descenders and above for tall letters and the line before. Tap-to-move, Enter/new line, W/S and the starting box all place the box this way, one line spacing per step.
- **Page column.** Centred, leaving a dark margin on each side of at least ~140 px for the tool margin. The page area runs from the top of the window to the top of the strip. It scrolls by itself only when the red frame would leave the visible page area (no movement while the frame is visible), keeping the frame about a third of the way down.
- **Pen on the page area (above the strip).** A tap (pen down and up within ~8 px and ~300 ms) moves the box to that spot: the box snaps to the tapped line and starts slightly left of the tap. Drags on the page area do nothing and never ink.
- **Advance.** The faint right end of the strip (advance zone) moves the box along when a stroke ends there, as now. Space, Enter, WASD/arrows, Q/E zoom (changes lines visible) and Alt+pen pan keep working, all rebindable.
- **Cursor.** Over the strip, the system cursor is hidden and the app's crosshair/eraser ring is drawn in the strip, staying under the pen when the box moves (as fixed earlier). Over the page area and margins, a normal pointer.
- **Whole-page mode** (M, rebindable) stays: the strip disappears, the page column takes the full height, and the pen writes directly on the page column. The tool margin is the same in both modes. The old toolbar goes away.
- **Status.** Date and save state live small and dim in the top of the right margin. "Not saved" is shown prominently (red) whenever saving fails, in both modes.

### 2. Tool margin

**Decided by you:** pinned tools lie sideways in the dark left margin, tips pointing at the page (mockup option B); collapsed to just the current tool while writing; tools pinnable and unpinnable at will.

**My calls:**
- **Collapsed:** only the current tool shows, near the top of the margin, plus small Pen Lab and Settings (gear) buttons at the bottom, dimmed.
- **Expanded:** all pinned tools in a vertical column, current one slid further out. Opens when you press "Show tools" (default `T`) or hover the margin with mouse or pen. Closes after you pick, after the tuck-away delay (Appearance setting, default 1.5 s after the pointer leaves), or on Esc.
- **Picking:** click/tap a tool, or number keys 1–9 for pinned slots 1–9 in tray order (eraser and lasso count as slots if pinned). Picking never opens anything while you are mid-stroke (tool switches already finish the current gesture first).
- **Quick colour and size:** clicking the tool that is already selected opens a small popover beside it with colour swatches (recent colours + a custom picker) and a size slider with a live line sample. On a user pen it edits the pen. Built-in pens are read-only, so the first quick edit of a built-in makes a copy ("Ballpoint 2"), puts it in the built-in's slot, and unpins the built-in.
- **Eraser and lasso.** The eraser gets its own size (a radius saved in settings, default 4 page units, which is what you get today with the writing pens) instead of following the active pen; its icon's size dot shows it, and clicking the selected eraser opens a size-only popover. The lasso has no options; clicking it again does nothing.
- The pen can tap the margin (it's outside the strip, so it's a pointer there, never ink).

### 3. Cartoon tool icons

**Decided by you:** each tool is a cartoon of the real tool showing its colour and size (PencilKit-like), as in the tools mockup.

**My calls:**
- One SVG component draws any tool from data: `look` + ink colour + size. Looks: ballpoint, fineliner, fountain, brush, pencil, marker, highlighter, eraser, lasso. The tip and a barrel band use the ink colour; a dot on the barrel shows the size (scaled and clamped so 1–20 units stay readable). Highlighter tip is drawn translucent.
- Pens get an optional `look` field. When missing, it's derived: built-in id first, then renderer (`nib` → fountain, `stamp` → pencil, `marker` + multiply blend → highlighter, `marker` → marker, `outline` → ballpoint). Pen Lab gets a "Looks like" picker. Old saved pens and old strokes stay valid.
- Icons are drawn horizontally in the margin (tip to the right), upright in Settings › Tools.

### 4. Settings screen

**Decided by you:** pinnable tools; paper settings such as colours, lines and grids; "anything else that makes sense".

Opens from the gear or a key (default `Ctrl+,`); `Esc` closes. A full-window dark overlay with a section list on the left (as in the settings mockup). Every change applies at once and the page behind updates live. While Settings or Pen Lab is open the pen is a pointer, never ink.

- **Tools:** every tool (built-ins, your pens, eraser, lasso) with a pin toggle, drag to reorder (the order is the margin order and the 1–9 slots), quick colour and size, "Open in Pen Lab", and "New pen" (duplicates the selected one into Pen Lab). New pens made in Pen Lab are pinned at the end.
- **Paper:** pattern (blank, ruled, grid, dots); paper colour; line colour; line strength; line spacing; left margin line on/off; live preview. Grid and dot spacing equal the line spacing. Applies to the page globally (there's only today's page in this round). Changing spacing doesn't move existing ink. Dark paper is allowed; ink colours are not adjusted automatically.
- **Writing:** lines visible in the strip (starting zoom for each day), strip height on screen, advance zone width, how far the box moves on advance, advance on lift on/off.
- **Keys & buttons:** a row per action with up to two bindings each. Click a binding, then press the new key or tablet/pen button. A binding already used elsewhere is flagged, with a one-click "move it here". Per-action reset and "Reset all". Each row lights up while its key is pressed, so the tablet driver mapping can be checked. `Esc` is fixed (always cancels/closes) and can't be rebound. Bindings are suspended while a text field has focus.
- **Appearance:** chrome theme (dark default, light), tool-margin tuck-away delay, show date/status (the "not saved" warning shows regardless).

### 5. Keys: actions and defaults

Keys become a table of actions plus your bindings, replacing the `switch` in `src/view/keys.ts`. Defaults (today's keys plus the new ones):

| Action | Default |
|---|---|
| Undo / Redo | `Ctrl+Z` / `Ctrl+Y`, `Ctrl+Shift+Z` |
| Advance / New line | `Space` / `Enter` |
| Toggle mode | `M` |
| Show tools | `T` |
| Eraser / Lasso (toggle) | `X` / `L` |
| Pinned tool 1–9 | `1`–`9` |
| Pen Lab / Settings | `P` / `Ctrl+,` |
| Zoom in / out | `Q`, `+` / `E`, `-` |
| Move box left/right/up/down | `A`, `←` / `D`, `→` / `W`, `↑` / `S`, `↓` |
| Delete selection | `Delete`, `Backspace` |
| Pan with pen (hold) | `Alt` |

- Your stylus's lower button already sends `X` from the Gaomon driver, so it toggles the eraser with these defaults; no migration is needed.
- A binding is a key plus exact Ctrl/Alt/Shift/Meta state; letters are case-insensitive. Hold actions (pan) bind a key and act while it is held.
- Enter and Space are still always swallowed so they never click a focused button.

### 6. Settings storage

- One versioned JSON object under `pcnotes.settings` in localStorage: paper, writing, keys, tools (pinned ids in order), appearance.
- Loading never throws: each field falls back to its default when missing or invalid, unknown fields are ignored, and a newer/garbled object falls back to defaults field by field.
- First run with no settings: all built-ins, eraser and lasso pinned in today's order.
- The app reopens in the mode you last used (`pcnotes.view.mode`, as today); there is no separate "default mode" setting.
- Saved on every change. View state (current mode, box position, active pen) stays where it is today.
- Line spacing moves from the `LINE_SPACING` constant into settings; the constant stays as the default.

### 7. Pen Lab

Behaviour unchanged. Restyled to the new dark chrome, opened from the margin button, `P`, or Settings › Tools. Adds the "Looks like" picker.

## Testing

- Test-first (Vitest) for the pure parts: settings parsing/defaults/migration; key bindings (matching, conflicts, capture normalisation, hold actions); strip layout and input mapping (x and y scale equal for any window/strip size; strokes past the strip edge keep mapping; tap-to-move); paper pattern line positions; `look` derivation; pin/reorder/slot logic and the built-in quick-edit copy.
- Visual checks in the browser with synthetic pen events, as in earlier steps: strip writing, margin collapse/expand, settings live update.
- `npm run tauri dev` launches cleanly; you check with the tablet: strip writing feels undistorted, tablet/pen buttons trigger their bindings, nothing moves while writing.

## Left to the builder

Exact visual styling (spacing, shadows, fonts, animation timings), icon art details within the mockup's style, popover placement, how the settings controls look, file/component layout, and the light theme's colours.
