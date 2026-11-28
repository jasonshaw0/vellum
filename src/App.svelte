<script lang="ts">
  // The app: open the notes folder (or ask for one), then the open page in the notebook.
  // Owns everything that outlives a page: the library, pens, settings and their saving.
  import { onMount } from "svelte";
  import { invoke, isTauri } from "@tauri-apps/api/core";
  import { createPresetStore, type PresetStore } from "./pens/store";
  import { classifyFolder, createFolderHost } from "./notes/folder";
  import { Library, NewerFormatError } from "./notes/library";
  import { PageSession } from "./notes/pageSession";
  import { PENS, SETTINGS } from "./notes/paths";
  import { browserLocalData, readJsonFile, setupFolder } from "./notes/setup";
  import { errorReason, type NotesStore } from "./notes/store";
  import { createAutosaver, type Autosaver } from "./ui/autosave";
  import Dialog, { type DialogSpec } from "./ui/kit/Dialog.svelte";
  import { overlays } from "./ui/overlay/stack.svelte";
  import PromptDialog from "./ui/app/PromptDialog.svelte";
  import Welcome from "./ui/app/Welcome.svelte";
  import type { LibraryAction, NoteMenuAction } from "./notes/actions";
  import Sidebar from "./ui/library/Sidebar.svelte";
  import CalcPanel from "./ui/calc/CalcPanel.svelte";
  import WritingScreen from "./ui/notebook/WritingScreen.svelte";
  import PenLab from "./ui/penLab/PenLab.svelte";
  import Settings from "./ui/settings/Settings.svelte";
  import { createSettingsStore, type SettingsStore } from "./ui/settings/store.svelte";
  import { activeItem, dropMissingPresets, isPen } from "./tools/slots";
  import { pageFile } from "./notes/paths";
  import { load, save } from "./ui/storage";
  import { pickFiles } from "./ui/files";
  import { importPdf } from "./notes/importPdf";
  import { pdfError, pdfPages } from "./render/pdf";
  import { exportNotePdf } from "./export/exportNote";
  import { COLORS, FONTS } from "./styles/tokens";

  const host = createFolderHost();
  const lastPageKey = (folder: string) => `vellum.lastPage.${folder}`;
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

  let libraryError: string | null = $state(null);
  let dialog: DialogSpec | null = $state.raw(null);
  /** Settings or the Pen Lab (the Pen Lab is for one tool of the case). */
  let panel: { kind: "settings" } | { kind: "penLab"; tool: string } | null = $state(null);
  /** The handwriting calculator floats over the notebook and stays open across notes. */
  let calcOpen = $state(false);
  let prompt: { title: string; label: string; initial: string; confirm: string; submit: (t: string) => void } | null = $state(null);
  /** Bumps when the pens change, so lists of them redraw. */
  let pensVersion = $state(0);
  /** Time of the last successful save of the open note ("10:42"). */
  let savedAt = $state("");
  const clock = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  function pageStatus(e: string | null) {
    pageError = e;
    if (!e) savedAt = clock();
  }

  // The theme follows settings once a folder is open; index.html paints the last one used
  // before that, from this copy.
  $effect(() => {
    const theme = settings?.current.appearance.theme;
    if (!theme) return;
    document.documentElement.dataset.theme = theme;
    save("vellum.theme", theme);
  });

  /** Esc closes the top overlay (sheet, popover, menu, key capture) before anything else sees it. */
  function onEscape(e: KeyboardEvent) {
    if (e.key === "Escape" && overlays.closeTop()) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  /** The open note and its course, as the library has them now. */
  const current = $derived.by(() => {
    void libVersion;
    return page && library ? library.find(page.id) : null;
  });

  // New notes get the paper chosen in Settings › Paper.
  $effect(() => {
    if (library && settings) library.paperSize = settings.current.paper.size;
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
      return { ok: false, reason: `${path} already has other files in it, so Vellum won't mix its own in.`, offer: host.join(path, "Vellum") };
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
      // A slot whose pen was deleted goes back to its built-in.
      const fixed = dropMissingPresets(settingsStore.current.tools, presetStore);
      if (fixed !== settingsStore.current.tools) settingsStore.update((x) => (x.tools = fixed));
      latestSettings = settingsStore.serialize();

      const last = load(lastPageKey(path));
      const pageId = last && lib.find(last) ? last : (lib.mostRecent() ?? (await lib.ensurePage())).id;
      const session = await PageSession.open(lib, s, pageId, pageStatus);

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
      if (e instanceof NewerFormatError) return { ok: false, reason: `${path} was made by a newer Vellum. Update Vellum to open it.`, offer: null };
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
      const sub = host.join(p, "Vellum");
      dialog = {
        title: "That folder has other files",
        message: `Vellum keeps its files to itself. Use a new folder ${sub} instead?`,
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
    if (page?.id === id) return;
    if (page && !(await page.flush())) {
      libraryError = `The open page can't be saved (${saveError ?? "could not write"}), so it stays open.`;
      return;
    }
    try {
      const next = await PageSession.open(lib, s, id, pageStatus);
      page?.dispose();
      pageError = null;
      page = next;
      save(lastPageKey(folder), id);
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
    const next = await PageSession.open(lib, s, entry.id, pageStatus);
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
        case "setCloth":
          await lib.setCourseCloth(a.id, a.cloth);
          break;
        case "duplicatePage": {
          // Opened straight away, so it is clear which one is the copy.
          if (a.id === openId && page && !(await page.flush())) throw new Error("The note can't be saved, so it was not copied.");
          const copy = await lib.duplicatePage(a.id);
          libVersion++;
          await openPage(copy.id);
          return;
        }
        case "createPage": {
          const p = await lib.createPage(a.courseId, a.title);
          libVersion++;
          await openPage(p.id);
          return;
        }
        case "importPdf": {
          const [file] = await pickFiles(".pdf,application/pdf");
          if (!file) return;
          const s = settings!.current;
          const data = new Uint8Array(await file.arrayBuffer());
          const p = await importPdf(lib, a.courseId, { name: file.name, data }, { size: s.paper.size, pdf: s.pdf }, async (bytes, asset) => {
            try {
              return await pdfPages.pageSizes(bytes, asset);
            } catch (e) {
              throw new Error(`Couldn't import “${file.name}”: ${pdfError(e)}.`);
            }
          });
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

  // ---------- the open note's menu ----------
  async function noteAction(a: NoteMenuAction) {
    const f = current;
    if (!f || !page) return;
    switch (a.kind) {
      case "rename":
        prompt = {
          title: "Rename note",
          label: "Title",
          initial: f.page.title,
          confirm: "Rename",
          submit: (t) => {
            prompt = null;
            void libraryAction({ kind: "renamePage", id: f.page.id, title: t });
          },
        };
        return;
      case "duplicate":
        return libraryAction({ kind: "duplicatePage", id: f.page.id });
      case "moveTo":
        return libraryAction({ kind: "movePageTo", id: f.page.id, courseId: a.courseId });
      case "exportPdf":
        return exportPdf(page, f.page.title);
      case "reveal":
        try {
          await invoke("notes_reveal", { path: pageFile(f.course.id, f.page.id) });
        } catch (e) {
          info("Couldn't show the note", errorReason(e));
        }
        return;
      case "delete":
        dialog = {
          title: `Delete “${f.page.title}”?`,
          message: "The note and its ink go to the trash folder inside your notes folder.",
          buttons: [
            { label: "Cancel", onclick: () => (dialog = null) },
            {
              label: "Delete note",
              danger: true,
              onclick: () => {
                dialog = null;
                void libraryAction({ kind: "deletePage", id: f.page.id });
              },
            },
          ],
        };
        return;
    }
  }

  // ---------- Export PDF… ----------
  async function exportPdf(session: PageSession, title: string) {
    const s = settings!.current;
    const L = COLORS.light;
    let cancelled = false;
    const progress = (done: number, total: number) => {
      // The save dialog comes next: this one goes before it.
      if (done >= total) {
        dialog = null;
        return;
      }
      dialog = {
        title: "Exporting PDF",
        message: `Drawing sheet ${done + 1} of ${total}…`,
        buttons: [{ label: "Cancel", onclick: () => ((cancelled = true), (dialog = null)) }],
      };
    };
    try {
      await exportNotePdf(
        session.doc,
        title,
        {
          // Light paper whatever the theme; a fixed paper or rule colour is kept, as on screen.
          spec: { pattern: s.paper.pattern, pitch: s.paper.pitch, marginLine: s.paper.marginLine, lineStrength: s.paper.lineStrength },
          colors: {
            paper: s.paper.paperColor === "auto" ? L.paper : s.paper.paperColor,
            rule: s.paper.lineColor === "auto" ? L.rule : s.paper.lineColor,
            margin: L["rule-margin"],
            eyebrow: L.oxblood,
            folio: L["ui-muted"],
          },
          fonts: { ui: FONTS.ui, serif: FONTS.serif },
        },
        { onprogress: progress, cancelled: () => cancelled },
      );
    } catch (e) {
      info("Couldn't export the PDF", e instanceof Error && !("code" in e) ? e.message : `It couldn't be saved: ${errorReason(e)}.`);
    }
  }

  function openFromNotebook(what: "settings" | "penLab" | "calculator") {
    if (what === "calculator") calcOpen = !calcOpen;
    else if (what === "settings") panel = { kind: "settings" };
    else {
      const tools = settings?.current.tools;
      const active = tools ? activeItem(tools) : null;
      const pen = active && isPen(active) ? active : tools?.items.find(isPen);
      panel = { kind: "penLab", tool: pen?.id ?? "" };
    }
  }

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
{:else if screen.kind === "ready" && page && pens && settings && library && current}
  {#key page}
    <WritingScreen
      {settings}
      {pens}
      {page}
      course={current.course}
      noteTitle={current.page.title}
      noteCreated={current.page.created}
      courses={libraryCourses}
      {saveError}
      {savedAt}
      blocked={dialog !== null || pageGone || prompt !== null}
      onopen={openFromNotebook}
      onnote={noteAction}
      forceSidebar={pageGone}
    >
      {#snippet sidebar()}
        <Sidebar courses={libraryCourses} openPageId={page!.id} notices={library!.notices} error={libraryError} onopen={openPage} onaction={libraryAction} />
      {/snippet}
    </WritingScreen>
  {/key}
  {#if calcOpen}
    <CalcPanel theme={settings.current.appearance.theme} {settings} {pens} onclose={() => (calcOpen = false)} />
  {/if}
  {#if panel?.kind === "settings"}
    <Settings
      {settings}
      {pens}
      {pensVersion}
      notesFolder={folder}
      onchangefolder={() => {
        panel = null;
        void changeFolder();
      }}
      onopenlab={(tool) => (panel = { kind: "penLab", tool })}
      onclose={() => (panel = null)}
    />
  {:else if panel?.kind === "penLab"}
    <PenLab
      {pens}
      {settings}
      toolId={panel.tool}
      onpenschange={() => {
        pensVersion++;
        pensSaver?.schedule();
      }}
      onclose={() => (panel = null)}
    />
  {/if}
{/if}
{#if prompt}
  <PromptDialog title={prompt.title} label={prompt.label} initial={prompt.initial} confirm={prompt.confirm} onsubmit={prompt.submit} oncancel={() => (prompt = null)} />
{/if}
{#if dialog}
  <Dialog {...dialog} />
{/if}

<svelte:window onkeydowncapture={onEscape} />
