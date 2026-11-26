# pcnotes wireframes: independent take

These notes go with `index.html` in this folder, which holds the wireframes. They cover the design rationale, the proposed button mapping, the trade-offs I weighed and the open questions.

## The core principle

**The pen writes and the other hand switches.** The S620 has no screen, so every trip the pen makes to a control is a blind, long hand movement, and it costs you your place on the line. So:

1. The pad maps only onto the writing surface, never onto chrome. A toolbar inside the mapped area would steal pad area and invite exactly those trips.
2. Frequent switches go on the four tablet keys, which sit under the non-writing hand and cost no pen travel, and on the two barrel buttons.
3. The one thing that needs the pen to choose (which pen) happens in a ring that opens around the nib where it already is. The farthest target is about 2 cm away.
4. Chrome lives in screen space the pad can't reach anyway: the strip left over because a 16:9 monitor is wider than the 1.6:1 pad.

## Pad mapping (section 0)

- In the Gaomon driver, map the pad to a **1.6:1 rectangle R** on the monitor. On 1920×1080, that's x 269–1920, y 0–1032: flush right, above the taskbar. The 269 px strip on the left becomes the rail. The rail costs no writing area, because the page is limited to 1.6:1 anyway.
- **The driver maps once and the app remaps.** pcnotes turns the pen position in R into a normalised pad coordinate (u, v) and maps that onto whichever surface is active: the visible page, the zoom box, the Pen Lab test strip, or (while K4 is held) the whole window. This is the spec's `InputMapper`, extended with two more targets. The layout can change (focus mode, zoom mode, the Lab) without touching the driver.
- The app is frameless (title and window buttons sit in the rail) and runs maximised. R must lie inside the window. If it doesn't, Settings warns, because strokes outside the window would go to other apps.
- The system cursor is hidden over the writing surface. The app draws its own nib cursor: a dot the size of the pen width plus a faint crosshair.
- **Calibrate by tapping two pad corners** instead of typing numbers. This also catches a driver mapping that was changed later or that isn't 1.6:1, which would turn circles into ovals.
- **Line spacing is set in millimetres on the pad** (default about 7 mm, giving about 15 lines in whole-page mode). That's what decides how big you have to write. Pixels mean nothing to a hand.

## Two layers: writing and pointer

Normally the pen can only write (or erase or lasso). **While K4 is held, the pad maps to the whole window** and the pen becomes a pointer that can tap the rail, a page thumbnail, the minimap or the zoom overview, and drag to scroll. Release K4 and it's paper again. This is the only route for the pen into chrome, and that's deliberate. It removes a whole class of accidents, such as a stray stroke hitting a toolbar.

## Proposed button mapping

| Button | Action | Tap | Hold | Driver key |
|---|---|---|---|---|
| Pen U (upper barrel) | Pen switch | swap to the previous pen | open the quick ring at the nib; release over a target | `Q` |
| Pen L (lower barrel) | Eraser | toggle eraser | eraser while held (momentary) | `E` |
| K1 | Undo | undo | repeat undo | `Ctrl+Z` |
| K2 | Advance | whole page: scroll ⅔ view; zoom: box → | zoom: new line | `Space` |
| K3 | Lasso | one-shot lasso (one loop, act, done) | lasso while held | `L` |
| K4 | Pointer | open the navigator | pad → whole window (pointer layer) | `H` |

Why this mapping:
- **Barrel buttons are for pen-ish things** (which pen, which end), because the writing hand is already holding them.
- **Tablet keys are for page-ish things** (undo, move on, select, navigate). Undo is the most frequent and gets K1. Advance is next and gets K2.
- **Momentary over toggle wherever possible.** A held eraser or lasso can't be forgotten, and letting go always returns you to writing. Tap and hold are told apart at about 250 ms.
- Redo, mode switch, Pen Lab, new page and focus mode are rare, so they stay on the keyboard: `Ctrl+Y`, `M`, `P`, `Ctrl+N`, `F11`, `Tab`, `1`–`8` for pen-case slots, and `Ctrl+PgUp/PgDn` for pages.
- Settings › Buttons has live detection: press any button and its row lights up, so checking the driver mapping takes seconds.

## Screen by screen

1. **Whole-page writing (1a, 1b).** There's no toolbar over the page. The rail holds the notebook switcher, the page list, the endless-page minimap, the 8-slot pen case, save state, and the Lab and Settings buttons. **There's no auto-scroll**: shifting the page under an absolute pen moves the line you were aiming at, so K2 scrolls instead, putting the last written line about 3 lines from the top. Focus mode (F11) hides the rail, goes fullscreen and centres the page (the app remaps, so the driver stays as it was). The only gain is the taskbar band and calm, and the gutters keep a tiny read-only HUD.
2. **Zoom box (2a, 2b).** The box **has to stay 1.6:1** because it is the pad. Any other shape distorts handwriting. At 4× it covers about 3.7 lines, and a line is about 27 mm tall on the pad. A current-line band shows where you're expected to write, with the previous line faint. The overview runs at about 60% of full width, because at full width the box outline would fill the overview strip and hide the context; it also shows the next box position as a dashed outline. The advance zone is the right 25%: lifting the pen there slides the box 60% on pen-up. At the end of a line it wraps; K2-hold starts a new line; K4-hold remaps the pad to the overview so you can tap to move the box back and fix something.
3. **Quick ring.** Hold U and the ring opens centred on the hovering nib. Slide toward a target (without touching the pad, so nothing inks) and release U. The bands, from the inside out: a centre (no change), 8 petals holding the pen-case presets, a top arc with 7 colours and a bottom arc with 5 sizes. Each slot keeps its angle, so it becomes muscle memory. Tapping U swaps to the previous pen (pen ↔ highlighter, black ↔ red), which covers most mid-sentence switches with zero travel. Colour and size changes are **overrides** marked •, saved into the preset only from the Lab.
4. **Pen Lab.** A full view, with no tabs, where every section is visible at once. **While the Lab is open, the pad maps to the test strip** (1.6:1, the notebook's ruled spacing), so you test with the pen and tune with the mouse. It has:
   - pen-type chips (these set the renderer), a stabiliser segmented control that shows only the active stabiliser's parameters plus "catch up on lift" and an estimated lag readout;
   - a pressure-curve editor with a live pressure dot, plus min/max width, smoothing, speed→width and curve presets;
   - start and end taper with a preview, and a cleanup strength slider ("Off = exactly as drawn");
   - a type-specific block at the bottom (nib angle, grain, blend);
   - Replay last stroke at ¼×, ½× or 1×, sourced from the last stroke on the page by default, a raw overlay, a saved-version ghost, and a stroke inspector showing pressure before and after the curve, and speed;
   - Save, Save as new, Duplicate, Rename, Delete and Revert. Built-ins are templates, so saving one asks for a name and makes a copy.
5. **Navigation and empty states.** On first launch there's one decision (the folder), then you go straight to writing in "Notebook 1" with no naming dialog. Pad setup is offered as a checklist, not forced. An empty notebook shows a grey hint printed on the paper. Page files are created only on the first stroke, so a stray Ctrl+N leaves nothing on disk. The navigator overlay (Tab) is laid out **inside R**, so the pen can tap thumbnails. "+ New page" is the first tile. Thumbnails show handwriting, not titles.
6. **Lasso and eraser.** The lasso doesn't need closing. The action pill appears where the pen lifted (Delete, Cut, Copy, Duplicate, Restyle with the current pen, Re-smooth from raw samples, Colour), and every action also has a key. Drag inside to move, and use the corner handles to scale (which scales the raw samples). While the eraser is down, hit strokes are hatched (marked, not removed) and disappear on lift. A toast reports how many went, with the undo key. The eraser cursor is a dashed ring, so it never looks like a nib.
7. **Settings.** Notes folder (with counts and size), writing mode as two first-class tiles (zoom options show what they mean: lines in the box and line height on the pad), page and lines in pad millimetres with a 1:1 preview, pad calibration, the button table with live detection, and a keyboard reference.

## Trade-offs I weighed

- **Toolbar vs buttons and ring.** A toolbar is discoverable but costs about 10 cm of pen travel per switch plus finding your line again, and it shrinks R. I went with buttons and the ring, and used the rail (mouse, or K4) for discoverability. The cost is a learning curve and a dependence on the driver's hold support.
- **Mapping the pad to the whole screen vs to R.** Whole-screen mapping lets the pen reach everything but distorts (1.78 vs 1.6) and makes chrome a constant accident risk. R plus the K4 pointer layer keeps the geometry true and makes reaching chrome a deliberate act.
- **Auto-scroll vs manual advance in whole-page mode.** Auto-scroll is convenient but moves the target under an absolute pen. I chose manual (K2), and it's flagged as an open question.
- **Zoom-box shape.** A thin one-line strip would look like the spec's idea of a strip, but with uniform scaling the pad still covers a 1.6:1 region. Either the box shows several lines (the screen area "wasted" sits in the 16:9 gutters anyway) or most of the pad is dead. I chose to show several lines with a current-line band.
- **Ring colour and size as overrides vs edits.** Overrides keep presets stable and match the spec's "presets are saved in the Lab" model. The cost is a small "modified •" state to explain.
- **One-shot lasso vs a lasso mode.** One-shot means no mode is left on by accident. Holding K3 covers repeated selections.
- **Thumbnails vs page titles.** Handwriting is recognisable and needs no typing. The cost is that you can't search by title (search is out of scope for v1 anyway).
- **Single-letter driver keys vs chords.** Single letters are simple and memorable, but they'd type into rename fields, so the app has to suspend them while a text field has focus. Chords avoid that but are harder to set in the driver and to remember.

## Open questions

1. Does the Gaomon driver send key-down and key-up separately (true hold) for tablet keys and barrel buttons? The momentary eraser, the ring and the K4 pointer layer all depend on it. If not, they fall back to toggles.
2. Could barrel buttons come through Windows Ink pointer events (`buttons` bit) more reliably than as keyboard emulation, without Windows turning them into right-click?
3. What are the monitor's size, aspect ratio and DPI scaling? On a 16:10 screen there's no free strip, so the rail would cost writing area and focus mode would become the default.
4. How high does the S620 keep tracking the pen while it hovers? Release-to-select in the ring needs hover tracking during a 1–2 cm sideways slide.
5. Is a manual K2 advance enough in whole-page mode, or is "scroll when the pen lifts on the last two lines" wanted?
6. Is a zoom box showing about 3–4 lines (while you write on one) acceptable, or is a thin strip worth losing pad area?
7. What is a "page": a dated entry (per lecture or day) or a topic? This decides the prominence of Ctrl+N and the navigator's sort order.
8. Should ring colour and size be temporary overrides (proposed) or change the preset directly?
9. Is a whole-stroke eraser enough for v1, and is a partial eraser (splitting strokes) wanted later?
10. Is 8 pen-case slots the right number? The ring stays readable up to about 10.
11. Should driver keys be single letters (simple, but must be suspended while typing) or chords?
