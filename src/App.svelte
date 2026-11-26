<script lang="ts">
  // The app: open the notes folder (or ask for one), then the open page in the notebook.
  // Owns everything that outlives a page: the library, pens, settings and their saving.
  import { onMount } from "svelte";
  import { isTauri } from "@tauri-apps/api/core";
  import { createPresetStore, type PresetStore } from "./pens/store";
  import { classifyFolder, createFolderHost } from "./notes/folder";
  import { Library, NewerFormatError } from "./notes/library";
  import { PageSession } from "./notes/pageSession";
  import { PENS, SETTINGS } from "./notes/paths";
  import { browserLocalData, readJsonFile, setupFolder } from "./notes/setup";
  import { errorReason, type NotesStore } from "./notes/store";
  import { createAutosaver, type Autosaver } from "./ui/autosave";
  import Dialog, { type DialogSpec } from "./ui/app/Dialog.svelte";
  import Welcome from "./ui/app/Welcome.svelte";
  import LibraryView, { type LibraryAction } from "./ui/library/Library.svelte";
  import Notebook from "./ui/notebook/Notebook.svelte";
  import { createSettingsStore, type SettingsStore } from "./ui/settings/store.svelte";
  import { load, save } from "./ui/storage";

  const host = createFolderHost();
  const lastPageKey = (folder: string) => `pcnotes.lastPage.${folder}`;
  const FILE_SAVE_DELAY_MS = 300;
  /** How long closing waits for saves before asking what to do. */
  const CLOSE_WAIT_MS = 5000;

  type Screen = { kind: "loading" } | { kind: "welcome"; reason: string | null; offer: string | null } | { kind: "ready" };
  let screen: Screen = $state({ kind: "loading" });
  let busy = $state(false);

  // ---------- the open folder ----------
  let folder = $state("");
  let store: NotesStore | null = null;
  let library: Library | null = $state.raw(null);
  /** Bumps after every library change, so the Library and titles redraw. */
  let libVersion = $state(0);
  let pens: PresetStore | null = $state.raw(null);
  let settings: SettingsStore | null = $state.raw(null);
  let page: PageSession | null = $state.raw(null);
  let pensSaver: Autosaver | null = null;
  let settingsSaver: Autosaver | null = null;

  let pageError: string | null = $state(null);
  let pensError: string | null = $state(null);
  let settingsError: string | null = $state(null);
  const saveError = $derived(pageError ?? pensError ?? settingsError);

  let libraryOpen = $state(false);
  let libraryError: string | null = $state(null);
  let dialog: DialogSpec | null = $state.raw(null);

  $effect(() => {
    document.documentElement.dataset.theme = settings?.current.appearance.theme ?? "dark";
  });

  const title = $derived.by(() => {
    void libVersion;
    const f = page && library?.find(page.id);
    return f ? `${f.course.name} · ${f.page.title}` : "";
  });

  /** Saves an app file (pens, settings) inside the library's lock. */
  function fileSaver(lib: Library, s: NotesStore, path: string, text: () => string, setError: (e: string | null) => void): Autosaver {
    let reason = "could not write";
    return createAutosaver(
      () =>
        lib.exclusive(async () => {
          try {
            await s.write(path, text());
            return true;
          } catch (e) {
            reason = errorReason(e);
            return false;
          }
        }),
      FILE_SAVE_DELAY_MS,
      (ok) => setError(ok ? null : reason),
    );
  }

  /** Saves everything pending; true when nothing is left unsaved. */
  async function flushAll(): Promise<boolean> {
    const results = await Promise.all([page?.flush() ?? true, pensSaver?.flush() ?? true, settingsSaver?.flush() ?? true]);
    return results.every(Boolean);
  }

  function closeFolder() {
    page?.dispose();
    pensSaver?.dispose();
    settingsSaver?.dispose();
    page = null;
    pensSaver = settingsSaver = null;
    pageError = pensError = settingsError = null;
    libraryOpen = false;
  }

  type Opened = { ok: true } | { ok: false; reason: string; offer: string | null };

  /** Opens `path` as the notes folder: classify, set up if new, load, open a page. */
  async function openFolder(path: string): Promise<Opened> {
    let names: string[];
    try {
      names = await host.entries(path);
    } catch {
      return { ok: false, reason: `The notes folder ${path} can't be found. Was it moved, or is its drive disconnected?`, offer: null };
    }
    const kind = classifyFolder(names);
    if (kind === "other") {
      return { ok: false, reason: `${path} already has other files in it, so pcnotes won't mix its own in.`, offer: host.join(path, "pcnotes") };
    }
    try {
      closeFolder();
      await host.use(path);
      const s = host.store();
      if (kind === "new") await setupFolder(s, browserLocalData());
      const lib = await Library.load(s);
      const pensText = await readJsonFile(s, PENS, lib.notices);
      const settingsText = await readJsonFile(s, SETTINGS, lib.notices);

      const presetStore = createPresetStore(pensText);
      pensSaver = fileSaver(lib, s, PENS, () => presetStore.serialize(), (e) => (pensError = e));
      let latestSettings = settingsText ?? "";
      settingsSaver = fileSaver(lib, s, SETTINGS, () => latestSettings, (e) => (settingsError = e));
      const saver = settingsSaver;
      const settingsStore = createSettingsStore(settingsText, (json) => {
        latestSettings = json;
        saver.schedule();
      });
      latestSettings = settingsStore.serialize();

      const last = load(lastPageKey(path));
      const pageId = last && lib.find(last) ? last : (lib.mostRecent() ?? (await lib.ensurePage())).id;
      const session = await PageSession.open(lib, s, pageId, (e) => (pageError = e));

      store = s;
      library = lib;
      pens = presetStore;
      settings = settingsStore;
      page = session;
      folder = path;
      save(lastPageKey(path), pageId);
      libVersion++;
      return { ok: true };
    } catch (e) {
      closeFolder();
      if (e instanceof NewerFormatError) return { ok: false, reason: `${path} was made by a newer pcnotes. Update pcnotes to open it.`, offer: null };
      return { ok: false, reason: `Couldn't open ${path}: ${errorReason(e)}.`, offer: null };
    }
  }

  async function showFolder(path: string) {
    busy = true;
    const r = await openFolder(path);
    busy = false;
    screen = r.ok ? { kind: "ready" } : { kind: "welcome", reason: r.reason, offer: r.offer };
  }

  async function chooseFolder() {
    const p = await host.choose();
    if (p) await showFolder(p);
  }

  async function useSubfolder(sub: string) {
    busy = true;
    try {
      await host.use(sub);
    } catch (e) {
      busy = false;
      screen = { kind: "welcome", reason: `Couldn't create ${sub}: ${errorReason(e)}.`, offer: null };
      return;
    }
    await showFolder(sub);
  }

  // ---------- switching the folder (Settings → Notes) ----------
  function info(t: string, message: string) {
    dialog = { title: t, message, buttons: [{ label: "OK", primary: true, onclick: () => (dialog = null) }] };
  }

  async function switchTo(path: string) {
    const previous = folder;
    const r = await openFolder(path);
    if (r.ok) return;
    // The current folder was saved before switching; open it again as it was.
    const back = await openFolder(previous);
    screen = back.ok ? { kind: "ready" } : { kind: "welcome", reason: back.reason, offer: back.offer };
    info("Couldn't open that folder", r.reason);
  }

  async function changeFolder() {
    const p = await host.choose();
    if (!p || p === folder) return;
    if (!(await flushAll())) {
      info("Not saved", `The open page can't be saved (${saveError ?? "could not write"}), so the folder was not changed.`);
      return;
    }
    let names: string[];
    try {
      names = await host.entries(p);
    } catch {
      info("Couldn't open that folder", `${p} can't be found.`);
      return;
    }
    if (classifyFolder(names) === "other") {
      const sub = host.join(p, "pcnotes");
      dialog = {
        title: "That folder has other files",
        message: `pcnotes keeps its files to itself. Use a new folder ${sub} instead?`,
        buttons: [
          { label: "Cancel", onclick: () => (dialog = null) },
          {
            label: "Use subfolder",
            primary: true,
            onclick: async () => {
              dialog = null;
              const prev = folder;
              try {
                await host.use(sub);
              } catch (e) {
                await host.use(prev).catch(() => undefined);
                info("Couldn't create the folder", errorReason(e));
                return;
              }
              await switchTo(sub);
            },
          },
        ],
      };
      return;
    }
    await switchTo(p);
  }

  // ---------- pages and the Library ----------
  async function openPage(id: string): Promise<void> {
    const lib = library!, s = store!;
    if (page?.id === id) {
      libraryOpen = false;
      return;
    }
    if (page && !(await page.flush())) {
      libraryError = `The open page can't be saved (${saveError ?? "could not write"}), so it stays open.`;
      return;
    }
    try {
      const next = await PageSession.open(lib, s, id, (e) => (pageError = e));
      page?.dispose();
      pageError = null;
      page = next;
      save(lastPageKey(folder), id);
      libraryOpen = false;
      libVersion++;
    } catch (e) {
      libraryError = `Couldn't open the page: ${errorReason(e)}.`;
    }
  }

  /**
   * After the open page was deleted: the most recent one left, or a fresh "My notes" page.
   * The replacement opens before the old session goes; if it can't, the notebook stays
   * blocked (see pageGone) so nothing is written into a page that no longer exists.
   */
  async function reopenAfterDelete() {
    const lib = library!, s = store!;
    const entry = await lib.ensurePage();
    const next = await PageSession.open(lib, s, entry.id, (e) => (pageError = e));
    page?.dispose();
    page = next;
    pageError = null;
    save(lastPageKey(folder), entry.id);
  }

  /** The open page was deleted and no other page could be opened yet. */
  const pageGone = $derived.by(() => {
    void libVersion;
    return page !== null && library !== null && !library.find(page.id);
  });

  async function libraryAction(a: LibraryAction) {
    const lib = library!;
    libraryError = null;
    const openId = page?.id ?? "";
    const openCourse = lib.find(openId)?.course.id;
    const touchesOpen =
      ((a.kind === "deletePage" || a.kind === "movePageTo") && a.id === openId) || (a.kind === "deleteCourse" && a.id === openCourse);
    if (touchesOpen && page && !(await page.flush())) {
      libraryError = `The open page can't be saved (${saveError ?? "could not write"}), so nothing was changed.`;
      return;
    }
    try {
      switch (a.kind) {
        case "createCourse":
          await lib.createCourse(a.name);
          break;
        case "renameCourse":
          await lib.renameCourse(a.id, a.name);
          break;
        case "moveCourse":
          await lib.moveCourse(a.id, a.toIndex);
          break;
        case "deleteCourse":
          await lib.deleteCourse(a.id);
          break;
        case "createPage": {
          const p = await lib.createPage(a.courseId, a.title);
          libVersion++;
          await openPage(p.id);
          return;
        }
        case "renamePage":
          await lib.renamePage(a.id, a.title);
          break;
        case "movePage":
          await lib.movePage(a.id, a.toIndex);
          break;
        case "movePageTo":
          await lib.movePageTo(a.id, a.courseId);
          break;
        case "deletePage":
          await lib.deletePage(a.id);
          break;
      }
      if (openId && !lib.find(openId)) await reopenAfterDelete();
    } catch (e) {
      libraryError = e instanceof Error && !("code" in e) ? e.message : `That didn't work: ${errorReason(e)}.`;
      if (openId && !lib.find(openId)) libraryError += " Open or create a page to continue.";
    }
    libVersion++;
  }

  const libraryCourses = $derived.by(() => {
    void libVersion;
    return library?.courses() ?? [];
  });

  // ---------- start and close ----------
  function showCloseDialog(destroy: () => Promise<void>) {
    dialog = {
      title: "Not saved",
      message: `Your latest changes could not be saved: ${saveError ?? "saving is taking too long"}. Closing now loses them.`,
      buttons: [
        { label: "Close anyway", danger: true, onclick: () => void destroy() },
        {
          label: "Keep trying",
          primary: true,
          onclick: async () => {
            dialog = null;
            const timeout = new Promise<boolean>((r) => setTimeout(() => r(false), CLOSE_WAIT_MS));
            if (await Promise.race([flushAll(), timeout])) await destroy();
            else showCloseDialog(destroy);
          },
        },
      ],
    };
  }

  onMount(() => {
    let unlisten: (() => void) | null = null;
    let disposed = false;
    const onHidden = () => {
      if (document.visibilityState === "hidden") void flushAll();
    };
    const onUnload = () => void flushAll();
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("beforeunload", onUnload);

    if (isTauri()) {
      void (async () => {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        const off = await win.onCloseRequested(async (event) => {
          // The window closes only once everything is saved, or the user says so.
          // A save that hangs (an unreachable network folder) shows the dialog after a while.
          const timeout = new Promise<boolean>((r) => setTimeout(() => r(false), CLOSE_WAIT_MS));
          if (await Promise.race([flushAll(), timeout])) return;
          event.preventDefault();
          showCloseDialog(() => win.destroy());
        });
        if (disposed) off();
        else unlisten = off;
      })();
    }

    void (async () => {
      const current = await host.current().catch(() => null);
      if (current) await showFolder(current);
      else screen = { kind: "welcome", reason: null, offer: null };
    })();

    return () => {
      disposed = true;
      unlisten?.();
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("beforeunload", onUnload);
    };
  });
</script>

{#if screen.kind === "welcome"}
  {@const offer = screen.offer}
  <Welcome reason={screen.reason} offerSubfolder={offer} {busy} onchoose={chooseFolder} onsubfolder={() => offer && useSubfolder(offer)} />
{:else if screen.kind === "ready" && page && pens && settings && library}
  {#key page}
    <Notebook
      {settings}
      store={pens}
      {page}
      {title}
      {saveError}
      blocked={libraryOpen || dialog !== null || pageGone}
      notesFolder={folder}
      onpenschange={() => pensSaver?.schedule()}
      onlibrary={() => {
        libraryError = null;
        libraryOpen = true;
      }}
      onchangefolder={changeFolder}
    />
  {/key}
  {#if libraryOpen}
    <LibraryView
      courses={libraryCourses}
      openPageId={page.id}
      notices={library.notices}
      error={libraryError}
      onopen={openPage}
      onaction={libraryAction}
      onclose={() => {
        if (!pageGone) libraryOpen = false;
      }}
    />
  {/if}
{/if}
{#if dialog}
  <Dialog {...dialog} />
{/if}

<style>
  :global(:root[data-theme="dark"]) {
    color-scheme: dark;
    --bg: #26282e;
    --panel: #1f2126;
    --paper: #fffdf7;
    --paper-ink: #1f2430;
    --paper-muted: #6b7280;
    --paper-line: #dcd8d0;
    --ink: #e8e6e1;
    --muted: #9a9ca3;
    --line: #3a3d45;
    --hover: #2c2f36;
    --selected: #2f3a55;
    --accent: #3b5bab;
  }
  :global(:root[data-theme="light"]) {
    --bg: #f4f2ee;
    --panel: #fbfaf7;
    --paper: #fffdf7;
    --paper-ink: #1f2430;
    --paper-muted: #6b7280;
    --paper-line: #dcd8d0;
    --ink: #1f2430;
    --muted: #6b7280;
    --line: #dcd8d0;
    --hover: #efece6;
    --selected: #e3e9f5;
    --accent: #3b5bab;
  }
  :global(:root) {
    font-family: system-ui, "Segoe UI", sans-serif;
    font-size: 15px;
  }
  :global(body) {
    margin: 0;
    background: var(--bg);
    color: var(--ink);
  }
  :global(button) {
    font: inherit;
    font-size: 0.8rem;
    padding: 0.3rem 0.6rem;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: var(--panel);
    color: var(--ink);
    cursor: pointer;
  }
  :global(button:disabled) {
    opacity: 0.5;
    cursor: default;
  }
  :global(select, input[type="text"]) {
    font: inherit;
    font-size: 0.8rem;
    padding: 0.2rem 0.3rem;
    border: 1px solid var(--line);
    border-radius: 4px;
    background: var(--panel);
    color: var(--ink);
    min-width: 0;
  }
</style>
