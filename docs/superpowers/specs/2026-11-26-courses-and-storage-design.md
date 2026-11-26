# pcnotes courses and storage: courses of pages, saved as files in a notes folder

## Why

pcnotes is for working through **online math courses by hand**: following along and working problems on the Gaomon S620. Later rounds add math features (LaTeX conversion, handwriting-recognition calculators) that read the raw strokes already stored.

Today the app has one endless page per day, keyed by date and kept in `localStorage`. That doesn't fit coursework. Notes belong to a course, and a course has many pages ("3.2 Chain rule", "Problem set 4"). `localStorage` also caps out around 5–10 MB, which a few long pages of raw pen samples can fill, and it can't be backed up.

This round replaces "page per day" with **Course → Page** and moves all data into real files in a notes folder the user picks. It is step 4 (Storage) of the original build order, with the organisation changed. It doesn't need to be state of the art. It does need to be simple and safe.

## Goals

1. **Courses holding pages.** Create, rename, reorder and delete courses. Create, rename, reorder, delete and move pages between courses.
2. **A Library screen** to find and open pages, opened from the tool margin or a key.
3. **Files in a notes folder** chosen on first run and changeable later in Settings (e.g. to move notes into OneDrive). Pages, pens and settings all live there, so backing up the folder backs up everything.
4. **Crash-safe saving.** A crash or power cut mid-save can never corrupt or lose a page.
5. **Existing notes are kept.** Day pages already in `localStorage` are imported into a course.

## Non-goals (this round)

- Sections or nested folders. A "section" is just a page title.
- Search, tags, page thumbnails, sorting other than manual order.
- A trash/restore UI (deleted items go to a `trash/` folder that can be restored by hand).
- Per-course paper or pen settings. Paper stays global.
- Sync, export, multiple windows, the math features.
- Fixed-size sheets. Each page stays one endless scrolling sheet, as now.

## Anti-goals (failure even if it works)

- Any way to lose ink: a crash mid-save, mid-move or mid-import; deleting without confirmation; the window closing before the last save lands.
- The app writing anywhere outside the notes folder (apart from remembering where the folder is), or reading or writing paths that escape it.
- The writing screen changing while you write. The Library never opens on its own while a page is open.
- The import changing or deleting the original `localStorage` data.
- Silently falling back to `localStorage` or another folder when the notes folder can't be written. A failed save must show the existing red "Not saved" pill.

## Constraints

- Tauri 2 + WebView2, Svelte 5, TypeScript, Windows 11. CRLF line endings in source.
- Builds on: page model `src/doc/` (`PageDoc`, `serialize.ts`), autosave `src/ui/autosave.ts`, settings store `src/ui/settings/store.svelte.ts`, pen store `src/pens/store.ts`, `Notebook.svelte`, `StatusCorner.svelte`, key actions `src/keys/`.
- All existing tests keep passing. Pure logic is test-first (Vitest), as in earlier steps.
- `npm run dev` in a plain browser must still work for visual checks with synthetic pen events, so storage needs a browser implementation (see Approaches).

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| A. Tauri fs + dialog plugins, all file logic in TypeScript | Mostly config, but the picked folder is only in scope for the session unless a third plugin persists it; an atomic write is several separate calls from TS | Rejected |
| **B. A few small Rust commands for file access; dialog plugin only for the folder picker** | Rust owns the folder path, validates every path, and does write → flush → rename in one place; little Rust | **Chosen** |
| C. Stay on `localStorage` | No new code, but a 5–10 MB cap and no backup | Rejected |

## Design

### 1. Data model

- **Course:** `id`, `name`, ordered list of page entries.
- **Page entry** (in the course): `id`, `title`, `created` (ISO date-time).
- **Page file:** `version: 2`, `id`, `strokes` (same stroke encoding as today). The title lives only in the course file, so there's one source of truth for it.
- **Last edited** shown in the Library is the page file's modification time, returned by the list command, so the course file isn't rewritten on every save.
- `Page.date` in `src/doc/types.ts` is replaced by `id`. `parsePage` keeps reading version 1 files (date-keyed) for the import.
- Ids: short random ids (the existing `newId` style is fine).

### 2. Notes folder layout

```
<notes folder>/
  pcnotes.json            format version, course order (written last when a folder is set up)
  pens.json               user pen presets (same JSON the pen store serialises today)
  settings.json           Settings (same JSON as today)
  courses/<courseId>/
    course.json           name, ordered page entries
    pages/<pageId>.json   strokes
  trash/                  deleted courses and pages, moved here whole
```

Folder and file names are ids, never titles, so renames never touch files and titles may contain any character (`/`, `:`, `?`, `∫`).

**Self-healing on load:** a page file in a course's `pages/` folder that isn't listed in `course.json` is appended to that course as "Recovered page". A listed page with no file is dropped from the list. A course folder missing from `pcnotes.json` is appended to the end. This makes any interrupted multi-file operation (move, create, delete) recoverable without loss.

**Unreadable files** (bad JSON, truncated, edited by another tool) are never written over *(builder's call)*. Every loader returns one of three results: ok, missing, or unreadable. It never returns "empty". Before the app replaces an unreadable file, it copies the file to `trash/` with an `unreadable` tag and a timestamp, and shows a one-line notice in the Library naming it. In practice:
- Unreadable page: the copy is kept, and the page opens empty and writable.
- Unreadable `course.json`: the copy is kept, and the course is rebuilt from its page files as "Recovered page" entries.
- Unreadable `pens.json` / `settings.json`: the copy is kept, and defaults are used.

A file whose `version` is newer than the app knows is not touched at all. It's shown as "made by a newer pcnotes", and that page or course is read-only.

**Order of writes for multi-file operations**, so a crash leaves at worst a recoverable state, never a lost page:
- Create page: write the page file, then `course.json`.
- Move page: move the file into the destination `pages/`, then write the destination `course.json`, then the source `course.json`.
- Delete page or course: confirm in-app, move it to `trash/`, then update the lists.

**There is always at least one page** *(builder's call)*. The notebook always has a page loaded. Deleting the open page, or the course that holds it, opens the most recently edited page that's left. If the delete removes the last page anywhere, a course "My notes" with one empty page is created, the same as on first run. So the Library can always be closed with `Esc`.

### 3. Rust side (`src-tauri/src/`)

- The notes folder path is remembered in a small JSON file in the app's config directory (not in WebView storage, so clearing browser data doesn't lose it).
- Commands, all taking paths **relative to the notes folder**. Any absolute path, `..` segment or path that resolves outside the folder is rejected:
  - get / set the notes folder (set validates that the folder exists and is writable)
  - read a text file (missing file → "not found", distinct from other errors)
  - write a text file atomically: write `<name>.tmp`, flush and `sync_all`, rename over the target
  - list a directory: names, file/folder, modification time
  - rename/move within the folder (creating parent folders)
  - move to `trash/` (with a timestamped name so repeated deletes never collide)
- `tauri-plugin-dialog` for the folder picker.
- Rust unit tests for path validation and the atomic write.

### 4. TypeScript side

- **`NotesStore` interface** wrapping those operations, with three implementations: Tauri (calls the commands), memory (tests), and browser `localStorage` (so `npm run dev` visual checks still work; dev only).
- **Library model** (pure, test-first): load/heal the library from a `NotesStore`; create/rename/reorder/delete courses and pages; move a page; each operation does its writes in the order above.
- **Pens and settings** load from and save to `pens.json` / `settings.json` through the store. Startup becomes async: the app waits for the notes folder to load before showing the notebook.
- **Per-machine conveniences stay in `localStorage`:** last opened page id, writing mode, page zoom, box position and scroll per page id, Pen Lab selection, last settings section. Losing them is harmless. If the last opened page is gone, open the most recently edited page instead.
- **Autosave** works as today, debounced per page, writing the page file. Switching pages flushes the current page first. **Closing the window waits for the final write** (intercept the close request, flush, then close). Today's synchronous `localStorage` flush won't carry over, because file writes are async. If that final write fails, the window stays open and an in-app dialog says "Not saved: <reason>", with **Keep trying** (the default) and **Close anyway** *(builder's call)*. The window never closes silently with unsaved ink, and the user is never trapped.
- **"Not saved" pill** shows the real reason (folder missing, write failed, disk full) instead of "storage is full", and keeps retrying as today.

### 5. Library screen

Opens like Settings: full-screen over the notebook, from a new icon in the tool margin or the new **`library`** action (default key `O`, rebindable, group App). `Esc` closes it. Opening a page closes it.

```
+---------------------------------------------------------+
| Library                                          [x]    |
|-----------------+---------------------------------------|
| COURSES         | Calculus II                  [+ page] |
| > Calculus II   |   3.1 Integration by parts  · Nov 24  |
|   Linear Alg.   |   3.2 Trig substitution     · Nov 25  |
|   Imported      | > 3.3 Partial fractions     · today   |
| [+ course]      |                                       |
+-----------------+---------------------------------------+
```

- Left: courses in their order. Right: the selected course's pages with last-edited date. The open page is marked.
- Drag to reorder courses and pages. Each row has a menu: rename, move to course (pages), delete.
- New course / new page: a name field opens focused. A new page defaults to today's date as its title, so Enter alone works.
- Delete always asks in an in-app dialog (never a browser `confirm()`), saying how many pages a course delete removes.
- Typing in name fields never fires key actions (same rule as Settings).
- The status corner shows `Course · Page title` instead of the date.

### 6. First run and import

- **No notes folder set:** a welcome screen with "Choose notes folder" (suggested default `Documents\pcnotes`). Nothing can be written until a folder is chosen.
- **What counts as a pcnotes folder** *(builder's call)*: a folder that contains `pcnotes.json`. There are three cases:
  - **It has `pcnotes.json`** (e.g. after a reinstall): open it as is, and never import into it.
  - **It's empty, or has only leftovers from an interrupted import** (no `pcnotes.json`): treat it as new.
  - **It has other files but no `pcnotes.json`** (e.g. `Documents` itself): offer to use a `pcnotes` subfolder inside it instead, rather than mixing the layout in with unrelated files.
- **New folder:** create the layout, and write `pcnotes.json` **last**.
  - **Import:** if `localStorage` has day pages (`pcnotes.page.*`), user pens or settings, import them first. Day pages go into a course "Imported", one page per day (title = the date, oldest first). Pens and settings are copied too. Imported ids come from the source (e.g. the page id is derived from its date), so an import interrupted by a crash simply runs again on the next launch and overwrites its own partial files. The `localStorage` data is left untouched as a backup. Picking another new folder later imports the same day pages again. That is harmless and intended.
  - **Nothing to import:** create a course "My notes" with one empty page, so you can write straight away.
- **Folder becomes unavailable later** (deleted, drive gone): saves fail visibly (red pill, retried), and the next launch shows the welcome screen with the reason and the option to pick the folder again.
- **Changing the folder** (user's decision): Settings gets a "Notes folder" row showing the current path, with **Change…**. Changing flushes the open page and waits for that write. If the write fails, the change is refused with the reason. Then the app points at the new folder. **Nothing is copied.** The new folder is classified as above: a pcnotes folder opens as is, and a new folder is set up, including the import if `localStorage` still has data. Pens and settings reload from the new folder. The old folder is left untouched.
- The last opened page is remembered per folder path, so switching back reopens where you were. The per-page view conveniences are keyed by page id, which is unique across folders, so they need no change.

## Testing

- Vitest, test-first, against the memory `NotesStore`: library load and healing (orphan page, missing page file, unknown course folder); every library operation and its write order, including a simulated crash between writes then reload with nothing lost; unreadable files (copied aside, never overwritten; newer version left alone); always-one-page rule on delete; folder classification; import from fake `localStorage` (day pages, pens, settings, originals untouched, crash mid-import then re-run gives the same result, folder with `pcnotes.json` never imported into); page format v2 round-trip and v1 read; last-opened fallback.
- Rust unit tests: path validation (absolute, `..`, escapes), atomic write replaces an existing file and leaves no `.tmp`.
- Visual check in the browser (browser store): Library create/rename/reorder/move/delete, switching pages, status corner.
- `npm run tauri dev`, checked by the user with the tablet: pick a folder, old day pages appear under "Imported", write, kill the app mid-note, and the page reopens intact.

## Left to the builder

Exact Library styling and drag mechanics, the menu and dialog look, the Library margin icon art, id format, the exact Rust command names and signatures, whether the folder picker is called from Rust or TS, and the welcome screen's look.
