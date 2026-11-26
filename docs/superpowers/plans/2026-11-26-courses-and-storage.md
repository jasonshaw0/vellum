# Courses and Storage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace "one page per day in localStorage" with Course → Page notes saved as crash-safe files in a user-picked notes folder, with a Library screen.

**Architecture:** Six small Rust commands do all file access relative to the notes folder (path-checked, atomic writes). TypeScript talks to them through a `NotesStore` interface (Tauri, memory, and browser implementations). A pure `Library` model owns courses, pages, healing and write order. `App.svelte` becomes a small state machine (loading → welcome → ready) that owns the library, the pens store, the settings store and the open page's `PageSession`. `Notebook` is remounted per page with `{#key}`.

**Tech Stack:** Tauri 2 (Rust), `tauri-plugin-dialog`, Svelte 5, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-courses-and-storage-design.md`

## Global Constraints

- CRLF line endings in source files.
- The user asked for no test runs this round. Tests are still written as specified. Verification is `npm run check` (0 errors), `npm run build`, and `cargo build` / `cargo test --no-run` in `src-tauri`.
- Paths passed to Rust are relative to the notes folder, and use `/`. Rust rejects absolute paths, `..`, and any non-normal component.
- Never write over a file that failed to parse without first copying it to `trash/`.
- In-app dialogs only: no `alert`, `confirm` or `prompt`.
- Typing in text fields never fires key actions (the existing `resolveKey` target-tag rule).
- The "Not saved" pill stays visible whenever any save (page, pens, settings) is failing.

## Review Focus

1. **The autosaver fires while a library operation moves or trashes the open page.** Expected: the write goes to the page's current path, or is skipped if the page is gone. It never recreates the file at the old path. Pinned by the mutex + `pagePath` lookup test in Task 4.
2. **The window closes while a write is in flight or failing.** Expected: the close waits. On failure, the Keep trying / Close anyway dialog appears. Pinned by the `flush()` waits-for-in-flight test in Task 5.
3. **An import is interrupted, then re-run.** Expected: same result, with no duplicate pages. Pinned in Task 6.
4. **`course.json` is unreadable but its page files are fine.** Expected: a copy goes to `trash/`, the pages come back as "Recovered page", and no ink is lost. Pinned in Task 4.
5. **Deleting the last page anywhere.** Expected: "My notes" with one empty page is created and opened, and the Library can still close. Pinned in Task 4.

---

## File structure

```
src-tauri/src/notes.rs          path check, atomic write, commands, config file
src-tauri/src/lib.rs            registers commands + dialog plugin
src-tauri/capabilities/default.json   + dialog:allow-open, core:window:allow-destroy
src/notes/store.ts              NotesStore, Entry, StoreError, errorReason()
src/notes/memoryStore.ts        in-memory store for tests (fail/crash switches)
src/notes/browserStore.ts       localStorage-backed store (npm run dev only)
src/notes/tauriStore.ts         invoke()-backed store
src/notes/folder.ts             FolderHost (tauri + browser), classifyFolder()
src/notes/paths.ts              path builders, trashName()
src/notes/library.ts            Library model
src/notes/setup.ts              setupFolder(), importLocalStorage(), readJsonFile()
src/notes/pageSession.ts        PageSession: PageDoc + autosaver for the open page
src/doc/types.ts, serialize.ts, pageDoc.ts   Page keyed by id, format v2, readPage()
src/ui/autosave.ts              async write, awaitable flush
src/ui/settings/store.svelte.ts settings from text + persist callback
src/ui/app/Welcome.svelte       first run / folder unavailable / "use subfolder?"
src/ui/app/Dialog.svelte        in-app dialog (title, message, buttons)
src/ui/library/Library.svelte   the Library screen
src/ui/settings/NotesSection.svelte   "Notes folder" row with Change…
src/App.svelte                  state machine and wiring
src/ui/notebook/Notebook.svelte page/pens/settings/save state come in as props
```

---

### Task 1: Rust file commands

**Files:**
- Create: `src-tauri/src/notes.rs`
- Modify: `src-tauri/src/lib.rs`, `src-tauri/Cargo.toml`, `src-tauri/capabilities/default.json`, `package.json` (add `@tauri-apps/plugin-dialog`)

**Interfaces:**
- Produces (Tauri commands, camelCase args from JS):
  - `notes_dir_get() -> Option<String>`
  - `notes_dir_set(path: String) -> Result<(), String>`: `create_dir_all`, then a writable probe (write and delete `.pcnotes-probe`), then persist `{ "notesDir": path }` to `<app_config_dir>/config.json`.
  - `folder_entries(path: String) -> Result<Vec<String>, String>`: the top-level names in an absolute folder; `Err("missing:…")` if the folder does not exist (a remembered folder that is gone must show the welcome screen, never be recreated).
  - `notes_read(path: String) -> Result<Option<String>, String>`: `None` = not found.
  - `notes_write(path: String, text: String) -> Result<(), String>`: atomic.
  - `notes_list(path: String) -> Result<Vec<Entry>, String>` with `Entry { name, dir: bool, mtime: f64 /* ms since epoch */ }`, serialised camelCase. An empty vec if the folder is missing.
  - `notes_move(from: String, to: String) -> Result<(), String>`: creates parents, and fails if `to` exists.
  - Error strings are prefixed with a code: `missing:`, `full:`, `denied:` or `other:` (from `io::ErrorKind::NotFound / StorageFull / PermissionDenied`). `notes:` means no folder is set.

- [ ] **Step 1: Tests in `notes.rs` (`#[cfg(test)]`)**: `resolve(root, "a/b.json")` is ok; `resolve` rejects `""`, `"/x"`, `"C:/x"`, `"../x"`, `"a/../../x"`, `"a/./b"`. `write_atomic` creates a file, then replaces it with new text, and leaves no `.tmp` next to it. Use a unique dir under `std::env::temp_dir()`.
- [ ] **Step 2: Implement** `fn resolve(root: &Path, rel: &str) -> Result<PathBuf, String>` (every `Path::components()` item must be `Normal`) and `fn write_atomic(target: &Path, text: &str) -> io::Result<()>` (create parents, write `<name>.tmp`, `sync_all`, `fs::rename`). The state is `Mutex<Option<PathBuf>>`, loaded from the config in `setup`.
- [ ] **Step 3:** Register the commands and `tauri_plugin_dialog::init()`. Add the `dialog:allow-open` and `core:window:allow-destroy` permissions. Run `cargo add tauri-plugin-dialog` and `npm i @tauri-apps/plugin-dialog`.
- [ ] **Step 4:** `cd src-tauri && cargo build && cargo test --no-run` compile cleanly.
- [ ] **Step 5:** Commit `feat(tauri): notes folder file commands`.

### Task 2: NotesStore and folder host

**Files:**
- Create: `src/notes/store.ts`, `memoryStore.ts`, `browserStore.ts`, `tauriStore.ts`, `folder.ts`, `paths.ts`
- Test: `src/notes/folder.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Entry { name: string; dir: boolean; mtime: number }
  export interface NotesStore {
    read(path: string): Promise<string | null>; // null = not found; throws StoreError otherwise
    write(path: string, text: string): Promise<void>; // atomic; throws StoreError
    list(dir: string): Promise<Entry[]>; // [] when missing
    move(from: string, to: string): Promise<void>; // throws if `to` exists
  }
  export class StoreError extends Error { code: "missing" | "full" | "denied" | "notes" | "other" }
  export function errorReason(e: unknown): string // "notes folder missing" | "disk is full" | "no permission to write" | "could not write"
  export class MemoryStore implements NotesStore { files: Map<string, {text: string; mtime: number}>; failWrites: boolean; /** throws after n more successful mutating calls */ crashAfter(n: number): void }
  export function createBrowserStore(prefix: string): NotesStore // keys `${prefix}${path}`
  export function createTauriStore(): NotesStore
  export type FolderKind = "pcnotes" | "new" | "other";
  export function classifyFolder(names: string[]): FolderKind
  export interface FolderHost { current(): Promise<string | null>; choose(): Promise<string | null>; entries(path: string): Promise<string[]>; use(path: string): Promise<void>; store(): NotesStore; join(path: string, name: string): string }
  export function createFolderHost(): FolderHost // isTauri() ? tauri : browser (fixed folder "browser")
  // paths.ts
  export const ROOT = "pcnotes.json", PENS = "pens.json", SETTINGS = "settings.json";
  export const courseFile = (c: string) => `courses/${c}/course.json`;
  export const pagesDir = (c: string) => `courses/${c}/pages`;
  export const pageFile = (c: string, p: string) => `courses/${c}/pages/${p}.json`;
  export function trashName(name: string, tag: string | null, now: Date): string // `trash/2026-11-26T10-04-05-123[-tag]-name`
  export function newId(): string // 10 chars [a-z0-9]
  ```
- `classifyFolder` rule: `pcnotes.json` present → `"pcnotes"`. Every name in `{courses, trash, pens.json, settings.json}` or ending `.tmp` (including no names at all) → `"new"`. Anything else → `"other"`.

- [ ] **Step 1: Tests:** `classifyFolder([])` → "new"; `["courses","pens.json","x.tmp"]` → "new"; `["pcnotes.json","Desktop.ini"]` → "pcnotes"; `["Music"]` → "other". `trashName("course.json","unreadable",new Date(Date.UTC(2026,10,26,10,4,5,123)))` starts with `"trash/"` and ends with `"-unreadable-course.json"`. A `MemoryStore` `move` onto an existing path rejects.
- [ ] **Step 2: Implement.** `MemoryStore.list(dir)` derives its entries from the file keys under `dir/`, and `mtime` increments on every write.
- [ ] **Step 3:** `npm run check` → 0 errors.
- [ ] **Step 4:** Commit `feat(notes): store interface and folder host`.

### Task 3: Page format v2

**Files:**
- Modify: `src/doc/types.ts`, `src/doc/serialize.ts`, `src/doc/pageDoc.ts`, `src/doc/doc.test.ts`
- Delete: `src/doc/date.ts` stays (used for default page titles).

**Interfaces:**
- Produces: `Page { id: string; strokes: Stroke[] }`; `PageDoc.id`; `serializePage(p)` writes `{ version: 2, id, strokes }`;
  `export type PageRead = { kind: "ok"; page: Page } | { kind: "newer"; page: Page } | { kind: "unreadable" }`;
  `export function readPage(json: string, id: string): PageRead`. It accepts versions 1 (no version / date-keyed) and 2. `version > 2` → "newer", with strokes parsed best-effort. Bad JSON, a non-object, or a missing `strokes` array → "unreadable". `parsePage` is removed.
- [ ] **Step 1: Update tests:** a v2 round-trip; `readPage("garbage","p")` → `{kind:"unreadable"}`; a v1 `{date, strokes}` → ok with `id` "p"; `{version:3, strokes:[]}` → kind "newer".
- [ ] **Step 2: Implement.** `npm run check` will flag `Notebook.svelte` until Task 7. That's expected.
- [ ] **Step 3:** Commit `feat(doc): pages keyed by id, format v2`.

### Task 4: Library model

**Files:**
- Create: `src/notes/library.ts`
- Test: `src/notes/library.test.ts`

**Interfaces:**
- Consumes: `NotesStore`, `paths.ts`, `trashName`, `newId`.
- Produces:
  ```ts
  export interface PageEntry { id: string; title: string; created: string; edited: number }
  export interface Course { id: string; name: string; pages: PageEntry[]; readonly: boolean }
  export class Library {
    static load(store: NotesStore, now?: () => Date): Promise<Library> // heals; throws NewerFormatError if pcnotes.json version > 1
    readonly notices: string[]                     // e.g. 'Couldn't read "Calculus" course file; a copy is in trash.'
    courses(): Course[]                            // deep copy, in order
    find(pageId: string): { course: Course; page: PageEntry } | null
    pagePath(pageId: string): string | null
    mostRecent(): PageEntry | null                 // highest edited, then latest created
    exclusive<T>(fn: () => Promise<T>): Promise<T> // one at a time; every op below runs inside it
    createCourse(name: string): Promise<Course>    // with no pages
    renameCourse(id: string, name: string): Promise<void>
    moveCourse(id: string, toIndex: number): Promise<void>
    deleteCourse(id: string): Promise<void>        // folder → trash
    createPage(courseId: string, title: string): Promise<PageEntry> // empty v2 page file, then course.json
    renamePage(pageId: string, title: string): Promise<void>
    movePage(pageId: string, toIndex: number): Promise<void>        // within its course
    movePageTo(pageId: string, courseId: string): Promise<void>     // file, dest course.json, source course.json
    deletePage(pageId: string): Promise<void>                       // file → trash, then course.json
    ensurePage(): Promise<PageEntry>               // returns mostRecent(), or creates "My notes" + one page titled with today's date
    touched(pageId: string, mtime: number): void   // after a page save
  }
  export class NewerFormatError extends Error {}
  ```
- `course.json`: `{ version: 1, name, pages: [{ id, title, created }] }`. `pcnotes.json`: `{ version: 1, courses: [id...] }`.
- Healing on load. If anything changed, write the healed `course.json` / `pcnotes.json` right away:
  - An unlisted page file → appended as "Recovered page".
  - A listed page with no file → dropped.
  - An unlisted course folder → appended.
  - A listed course with no folder → dropped.
  - An unreadable `course.json` → its text is copied to `trashName(...,"unreadable")`, then the course is rebuilt from its files with name "Recovered course".
  - A `course.json` with `version > 1` → `readonly: true`, never written. Ops on it throw.
- `edited` = the page file's `mtime` from `list(pagesDir)`.

- [ ] **Step 1: Tests (MemoryStore):**
  - Create course → create page → reload: the same titles and order.
  - Each healing case above. The unreadable case asserts a `trash/…-unreadable-course.json` exists with the original text.
  - `movePageTo` with `crashAfter(1)`, then reload: the page appears exactly once, in the destination course.
  - `createPage` with `crashAfter(1)`, then reload: it appears as "Recovered page".
  - `deletePage` on the only page anywhere, then `ensurePage()`: the result is in a course named "My notes".
  - `exclusive`: a page write queued during `movePageTo` resolves `pagePath` to the new path. After `deletePage`, `pagePath` is null.
  - A newer `course.json` is untouched after load, and `renameCourse` on it rejects.
- [ ] **Step 2: Implement.**
- [ ] **Step 3:** `npm run check` (errors only in Notebook/App are expected until Task 7).
- [ ] **Step 4:** Commit `feat(notes): library model with healing and safe write order`.

### Task 5: Async autosaver and page session

**Files:**
- Modify: `src/ui/autosave.ts`, `src/ui/autosave.test.ts`
- Create: `src/notes/pageSession.ts`

**Interfaces:**
- Produces:
  - `createAutosaver(write: () => Promise<boolean>, delayMs, onStatus?)` with `flush(): Promise<boolean>`. `flush` waits for an in-flight write, then writes again if a change is pending, and resolves `true` when nothing is left unsaved. Only one write is ever in flight.
  - `class PageSession { constructor(library: Library, store: NotesStore, entry: PageEntry, read: PageRead, onStatus: (error: string | null) => void); readonly doc: PageDoc; readonly readonly: boolean; changed(): void; flush(): Promise<boolean>; dispose(): void; static open(library, store, pageId, onStatus): Promise<PageSession> }`. `open` reads the file. If it's unreadable, it copies the text to trash with the `unreadable` tag, adds a notice to `library.notices`, and opens empty. The write runs inside `library.exclusive`, and skips (returns `true`) when `pagePath` is null. After a write it calls `library.touched`. Status errors come from `errorReason`.
- [ ] **Step 1: Update `autosave.test.ts`** to the async API with fake timers. Add: "flush during an in-flight write waits and then writes the newer change".
- [ ] **Step 2: Implement both.**
- [ ] **Step 3:** Commit `feat(notes): async autosave and page session`.

### Task 6: Folder setup and import

**Files:**
- Create: `src/notes/setup.ts`
- Test: `src/notes/setup.test.ts`

**Interfaces:**
- Produces:
  - `export interface LocalData { keys(): string[]; get(key: string): string | null }` (backed by `localStorage` in the app)
  - `setupFolder(store: NotesStore, local: LocalData, now?: () => Date): Promise<void>`. Writes the layout with `pcnotes.json` last.
  - `importLocalStorage(store, local): Promise<string[] /* course ids */>`
  - `readJsonFile(store, path, notices: string[], now?): Promise<string | null>`. Returns the text if it parses as JSON. Unreadable → copied to trash and noted, returns `null`.
- Import rules:
  - Each key `pcnotes.page.YYYY-MM-DD` whose `readPage` is not unreadable → page id `day-YYYY-MM-DD`, title `YYYY-MM-DD`, oldest first, in course id `imported`, name "Imported".
  - `pcnotes.pens` → `pens.json` and `pcnotes.settings` → `settings.json`, copied as is if they parse.
  - Never calls anything that removes localStorage keys.
  - With nothing to import → course "My notes" with one page.
- [ ] **Step 1: Tests:**
  - Two day pages + pens → the folder has `pcnotes.json` listing `["imported"]`, two page files, and `pens.json`. The `LocalData` mock still holds every key.
  - `crashAfter(2)` during setup, then `setupFolder` again: the same result, with two pages, not four.
  - Empty local data → one course "My notes" with one page.
  - `readJsonFile` on `"{bad"` → null, plus a trash copy and a notice.
- [ ] **Step 2: Implement.**
- [ ] **Step 3:** Commit `feat(notes): folder setup and localStorage import`.

### Task 7: App state machine, wiring Notebook to the session

**Files:**
- Modify: `src/App.svelte`, `src/ui/notebook/Notebook.svelte`, `src/ui/notebook/StatusCorner.svelte`, `src/ui/settings/store.svelte.ts`
- Create: `src/ui/app/Welcome.svelte`, `src/ui/app/Dialog.svelte`

**Interfaces:**
- `createSettingsStore(saved: string | null, persist: (json: string) => void)`
- Notebook props become `{ settings, store: PresetStore, page: PageSession, title: string /* "Course · Page" */, saveError: string | null, onpenschange(): void, onlibrary(): void }`. They're mounted as `{#key page.doc.id}`. Notebook no longer creates the pen store, the page doc or the autosaver. The box key becomes `pcnotes.view.box.<pageId>`. A read-only page refuses new gestures (except pan) and undo/redo/delete.
- `StatusCorner` props: `{ title, error: string | null, readonly: boolean, show }`. The pill text is `Not saved: ${error}`, and a read-only page shows "Read-only: made by a newer pcnotes".
- `Dialog.svelte` props: `{ title, message, buttons: { label: string; primary?: boolean; onclick(): void }[] }`, with `role="dialog"`.
- `Welcome.svelte` props: `{ reason: string | null; offerSubfolder: string | null; onchoose(): void; onsubfolder(): void }`.
- App state: `"loading" | { welcome: reason, offer } | "ready"`. `openFolder(path)` does: `entries` → `classifyFolder`. "other" → welcome with the subfolder offer (`host.join(path, "pcnotes")`). "new" → `setupFolder`. Then `Library.load`, `readJsonFile` for pens and settings, then the page: `localStorage["pcnotes.lastPage." + path]`, else `mostRecent()`, else `ensurePage()`. `NewerFormatError` → welcome with the reason.
- Pens and settings are each saved through their own autosaver (300 ms) inside `library.exclusive`. `saveError` is the first non-null of the page, pens and settings errors.
- Closing: `getCurrentWindow().onCloseRequested`. Await `flushAll()`. If it fails, `preventDefault()` and show the Dialog "Not saved: <reason>" with Keep trying (retry flushAll, then `destroy()` on success) / Close anyway (`destroy()`). In the browser, `beforeunload` → flushAll (the browser store is synchronous underneath).
- [ ] **Step 1: Implement.**
- [ ] **Step 2:** `npm run check` → 0 errors; `npm run build` succeeds.
- [ ] **Step 3:** Commit `feat(app): open notes folder, page sessions, safe close`.

### Task 8: Library screen, key, margin icon, Notes folder setting

**Files:**
- Create: `src/ui/library/Library.svelte`, `src/ui/settings/NotesSection.svelte`
- Modify: `src/keys/actions.ts`, `src/keys/binding.ts` (default `library: [b("o")]`), `src/ui/notebook/ToolMargin.svelte` (Library button above the Pen Lab), `src/ui/notebook/Notebook.svelte` (`library` action → `onlibrary()`; `run()` returns false while the library is open), `src/ui/settings/Settings.svelte` (section "Notes" with props `notesFolder: string`, `onchangefolder(): void`), `src/App.svelte`, `src/keys/keys.test.ts` (the default for `library` is `O`)

**Interfaces:**
- `Library.svelte` props: `{ courses: Course[]; openPageId: string; notices: string[]; error: string | null; onopen(pageId): void; onaction(a: LibraryAction): void; onclose(): void }` with
  `type LibraryAction = { kind: "createCourse"; name } | { kind: "renameCourse"; id; name } | { kind: "moveCourse"; id; toIndex } | { kind: "deleteCourse"; id } | { kind: "createPage"; courseId; title } | { kind: "renamePage"; id; title } | { kind: "movePage"; id; toIndex } | { kind: "movePageTo"; id; courseId } | { kind: "deletePage"; id }`.
- The layout follows the spec sketch. `Esc` closes it (like Settings). Reordering uses pointer drag on a row handle, which works with the pen. Each row's menu has Rename, Move to course (pages), Move up / Move down and Delete. Deletes confirm through `Dialog`, and a course delete states its page count.
- App handles actions as follows. Delete or move of the open page → `page.flush()` first. A delete of the open page, or of its course → open `mostRecent()` / `ensurePage()`. `onopen` → flush, and on failure stay and show the error in the Library. Otherwise open the session, save `lastPage`, and close the Library.
- Change folder: `host.choose()` → `flushAll()` (on failure, refuse with a Dialog) → classify. "other" → a Dialog offering the subfolder → `host.use(path)` → `openFolder`.
- [ ] **Step 1: Add the `library` action and default; update `keys.test.ts`.**
- [ ] **Step 2: Implement the components and wiring.**
- [ ] **Step 3:** `npm run check` → 0 errors; `npm run build` succeeds; `cargo build` succeeds.
- [ ] **Step 4:** Commit `feat(ui): library screen and notes folder setting`.
