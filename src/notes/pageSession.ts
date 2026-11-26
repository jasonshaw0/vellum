// The open page: its document plus the autosaver that writes it to its file.
// Saves run inside the library's lock and look the path up at write time, so a page
// that was moved is saved where it now is, and a deleted page is not written back.
import { PageDoc } from "../doc/pageDoc";
import { readPage, serializePage, type PageRead } from "../doc/serialize";
import { createAutosaver, type Autosaver } from "../ui/autosave";
import type { Library } from "./library";
import { trashName } from "./paths";
import { errorReason, type NotesStore } from "./store";

const SAVE_DELAY_MS = 500;

export class PageSession {
  readonly doc: PageDoc;
  /** Made by a newer pcnotes (the page or its course): shown, never saved. */
  readonly readonly: boolean;
  #autosaver: Autosaver;
  #error: string | null = null;

  constructor(
    private readonly library: Library,
    private readonly store: NotesStore,
    readonly id: string,
    read: Exclude<PageRead, { kind: "unreadable" }> | null,
    onStatus: (error: string | null) => void,
  ) {
    this.doc = new PageDoc(read?.page ?? { id, strokes: [] });
    this.readonly = read?.kind === "newer" || library.isReadonly(id);
    this.#autosaver = createAutosaver(() => this.#write(), SAVE_DELAY_MS, (ok) => onStatus(ok ? null : (this.#error ?? "could not write")));
  }

  /**
   * Reads the page file. An unreadable file is copied to trash/ first and the page opens
   * empty, so the next save cannot destroy the only copy.
   */
  static async open(library: Library, store: NotesStore, pageId: string, onStatus: (error: string | null) => void): Promise<PageSession> {
    const path = library.pagePath(pageId);
    if (!path) throw new Error(`No page ${pageId}`);
    const text = await store.read(path);
    let read: PageRead | null = text === null ? null : readPage(text, pageId);
    if (read?.kind === "unreadable") {
      await store.write(trashName(`page-${pageId}.json`, "unreadable", new Date()), text!);
      const title = library.find(pageId)?.page.title ?? pageId;
      library.notices.push(`Couldn't read the page "${title}"; a copy is in the trash folder and it opened empty.`);
      read = null;
    }
    return new PageSession(library, store, pageId, read, onStatus);
  }

  changed(): void {
    if (!this.readonly) this.#autosaver.schedule();
  }

  flush(): Promise<boolean> {
    return this.#autosaver.flush();
  }

  dispose(): void {
    this.#autosaver.dispose();
  }

  async #write(): Promise<boolean> {
    const json = serializePage(this.doc.toPage());
    return this.library.exclusive(async () => {
      const path = this.library.pagePath(this.id);
      if (!path) return true; // deleted: nothing to save
      try {
        await this.store.write(path, json);
      } catch (e) {
        this.#error = errorReason(e);
        return false;
      }
      this.#error = null;
      this.library.touched(this.id, Date.now());
      return true;
    });
  }
}
