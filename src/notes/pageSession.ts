// The open page: its document plus the autosaver that writes it to its file.
// Saves run inside the library's lock and look the path up at write time, so a page
// that was moved is saved where it now is, and a deleted page is not written back.
import { assets } from "../render/assets";
import { pdfPages } from "../render/pdf";
import { PageDoc } from "../doc/pageDoc";
import { readPage, serializePage, type PageRead } from "../doc/serialize";
import { emptyPage } from "../doc/types";
import { createAutosaver, type Autosaver } from "../ui/autosave";
import type { Library } from "./library";
import { trashName } from "./paths";
import { errorReason, toStoreError, type NotesStore } from "./store";

const SAVE_DELAY_MS = 500;

export class PageSession {
  readonly doc: PageDoc;
  /** Made by a newer Vellum (the page or its course): shown, never saved. */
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
    this.doc = new PageDoc(read?.page ?? emptyPage(id, "infinite"));
    this.readonly = read?.kind === "newer" || library.isReadonly(id);
    this.#autosaver = createAutosaver(() => this.#write(), SAVE_DELAY_MS, (ok) => onStatus(ok ? null : (this.#error ?? "could not write")));
  }

  /**
   * Reads the page file. An unreadable file (bad JSON, or bytes that are not text) is moved
   * to trash/ as it is and an empty page takes its place, so a save can never destroy it.
   */
  static async open(library: Library, store: NotesStore, pageId: string, onStatus: (error: string | null) => void): Promise<PageSession> {
    const path = library.pagePath(pageId);
    if (!path) throw new Error(`No page ${pageId}`);
    let read: PageRead | null;
    try {
      const text = await store.read(path);
      read = text === null ? null : readPage(text, pageId);
    } catch (e) {
      if (toStoreError(e).code !== "unreadable") throw e;
      read = { kind: "unreadable" };
    }
    if (read?.kind === "unreadable") {
      await library.exclusive(async () => {
        await store.move(path, trashName(`page-${pageId}.json`, "unreadable", new Date()));
        await store.write(path, serializePage(emptyPage(pageId)));
      });
      const title = library.find(pageId)?.page.title ?? pageId;
      library.notices.push(`Couldn't read the page "${title}"; it was moved to the trash folder and the page opened empty.`);
      read = null;
    }
    const session = new PageSession(library, store, pageId, read, onStatus);
    // Pictures in this note are read from its folder.
    assets.setLoader((name) => session.readAsset(name).catch(() => null));
    pdfPages.setLoader((name) => session.readAsset(name).catch(() => null));
    return session;
  }

  changed(): void {
    if (!this.readonly) this.#autosaver.schedule();
  }

  /** One of the note's files (an image, a PDF); null when it is missing. */
  async readAsset(name: string): Promise<Uint8Array | null> {
    return this.store.readBytes(`${this.library.assetDirOf(this.id)}/${name}`);
  }

  /** Saves a file beside the note (inside the library's lock). Names are content hashes, so rewriting is harmless. */
  async saveAsset(name: string, data: Uint8Array): Promise<void> {
    return this.library.exclusive(() => this.store.writeBytes(`${this.library.assetDirOf(this.id)}/${name}`, data));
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
