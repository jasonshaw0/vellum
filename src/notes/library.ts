// Courses and their pages, kept in the notes folder:
//   vellum.json                      { version, courses: [id...] }   (course order)
//   courses/<id>/course.json          { version, name, pages: [{ id, title, created }] }
//   courses/<id>/pages/<pageId>.json  the page's strokes
// Loading heals what an interrupted operation can leave behind, so no page is ever lost:
// unlisted files are adopted, listed files that are gone are dropped. Every operation
// orders its writes so that a crash between any two of them leaves a healable state.
import { localDateKey } from "../doc/date";
import { serializePage } from "../doc/serialize";
import type { PaperSize } from "../doc/sheets";
import { emptyPage, type Page } from "../doc/types";
import { COURSES, LEGACY_ROOT, ROOT, assetDir, courseDir, courseFile, newId, pageFile, pagesDir, trashName } from "./paths";
import { toStoreError, type NotesStore } from "./store";

export interface PageEntry {
  id: string;
  title: string;
  /** ISO date-time. */
  created: string;
  /** Last save, ms since the epoch (the page file's modification time). */
  edited: number;
}

/** Notebook cover colours in the Library. */
export type Cloth = "midnight" | "slate" | "oxblood" | "fir" | "vellum";
export const CLOTHS: readonly Cloth[] = ["midnight", "slate", "oxblood", "fir", "vellum"];
const isCloth = (v: unknown): v is Cloth => typeof v === "string" && (CLOTHS as readonly string[]).includes(v);

export interface Course {
  id: string;
  name: string;
  /** Cover colour; none means one is picked from its place in the list. */
  cloth?: Cloth;
  pages: PageEntry[];
  /** Written by a newer Vellum: shown, never changed. */
  readonly: boolean;
}

export const ROOT_VERSION = 1;
export const COURSE_VERSION = 1;

/** vellum.json was written by a newer Vellum; the folder is not opened. */
export class NewerFormatError extends Error {
  constructor() {
    super("This notes folder was made by a newer Vellum.");
    this.name = "NewerFormatError";
  }
}

type Json = Record<string, unknown>;
type ReadJson = { kind: "ok"; value: Json } | { kind: "missing" } | { kind: "unreadable" };

/** Unreadable: not JSON, not an object, or bytes that are not text (the store says "unreadable"). */
export async function readJson(store: NotesStore, path: string): Promise<ReadJson> {
  let text: string | null;
  try {
    text = await store.read(path);
  } catch (e) {
    if (toStoreError(e).code === "unreadable") return { kind: "unreadable" };
    throw e;
  }
  if (text === null) return { kind: "missing" };
  // Some editors add a byte-order mark; it is not part of the JSON.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  try {
    const v: unknown = JSON.parse(text);
    if (typeof v === "object" && v !== null && !Array.isArray(v)) return { kind: "ok", value: v as Json };
  } catch {
    // fall through
  }
  return { kind: "unreadable" };
}

const str = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v : fallback);
const version = (o: Json) => (typeof o.version === "number" ? o.version : 1);

export class Library {
  readonly notices: string[] = [];
  /** Paper for new notes (Settings › Paper). */
  paperSize: PaperSize = "a4";
  #courses: Course[] = [];
  #lock: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly store: NotesStore,
    private readonly now: () => Date,
  ) {}

  static async load(store: NotesStore, now: () => Date = () => new Date()): Promise<Library> {
    const lib = new Library(store, now);
    await lib.#load();
    return lib;
  }

  // ---------- reading ----------

  courses(): Course[] {
    return structuredClone(this.#courses);
  }

  find(pageId: string): { course: Course; page: PageEntry } | null {
    for (const course of this.#courses) {
      const page = course.pages.find((p) => p.id === pageId);
      if (page) return { course: structuredClone(course), page: { ...page } };
    }
    return null;
  }

  pagePath(pageId: string): string | null {
    const course = this.#courses.find((c) => c.pages.some((p) => p.id === pageId));
    return course ? pageFile(course.id, pageId) : null;
  }

  isReadonly(pageId: string): boolean {
    return this.#courses.find((c) => c.pages.some((p) => p.id === pageId))?.readonly ?? false;
  }

  mostRecent(): PageEntry | null {
    let best: PageEntry | null = null;
    for (const c of this.#courses) {
      for (const p of c.pages) {
        if (!best || p.edited > best.edited || (p.edited === best.edited && p.created > best.created)) best = p;
      }
    }
    return best ? { ...best } : null;
  }

  /** After a page save: its new modification time. */
  touched(pageId: string, mtime: number): void {
    for (const c of this.#courses) {
      const p = c.pages.find((x) => x.id === pageId);
      if (p) p.edited = mtime;
    }
  }

  /** Runs `fn` when no other library operation or page save is running. */
  exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.#lock.then(fn, fn);
    this.#lock = run.catch(() => undefined);
    return run;
  }

  // ---------- courses ----------

  createCourse(name: string): Promise<Course> {
    return this.#op(() => this.#createCourse(name));
  }

  renameCourse(id: string, name: string): Promise<void> {
    return this.#op(async () => {
      const c = this.#writable(id);
      c.name = name;
      await this.#writeCourse(c);
    });
  }

  setCourseCloth(id: string, cloth: Cloth): Promise<void> {
    return this.#op(async () => {
      const c = this.#writable(id);
      c.cloth = cloth;
      await this.#writeCourse(c);
    });
  }

  moveCourse(id: string, toIndex: number): Promise<void> {
    return this.#op(async () => {
      const from = this.#courses.findIndex((c) => c.id === id);
      if (from < 0) throw new Error(`No course ${id}`);
      const [c] = this.#courses.splice(from, 1);
      this.#courses.splice(Math.max(0, Math.min(toIndex, this.#courses.length)), 0, c!);
      await this.#writeRoot();
    });
  }

  deleteCourse(id: string): Promise<void> {
    return this.#op(async () => {
      const c = this.#writable(id);
      await this.store.move(courseDir(c.id), trashName(`course-${c.id}`, null, this.now()));
      this.#courses = this.#courses.filter((x) => x.id !== id);
      await this.#writeRoot();
    });
  }

  // ---------- pages ----------

  createPage(courseId: string, title: string): Promise<PageEntry> {
    return this.#op(() => this.#createPage(courseId, title));
  }

  /**
   * A note made from files (an imported PDF): the files first, then the note's file, then the
   * course list. A crash part way leaves either stray files in an unlisted folder or a page
   * file that is adopted as a recovered page.
   */
  importPage(courseId: string, title: string, make: (id: string) => Page, files: readonly { name: string; data: Uint8Array }[]): Promise<PageEntry> {
    return this.#op(async () => {
      const c = this.#writable(courseId);
      const now = this.now();
      const p: PageEntry = { id: newId(), title, created: now.toISOString(), edited: now.getTime() };
      for (const f of files) await this.store.writeBytes(`${assetDir(c.id, p.id)}/${f.name}`, f.data);
      await this.store.write(pageFile(c.id, p.id), serializePage({ ...make(p.id), id: p.id }));
      c.pages.push(p);
      await this.#writeCourse(c);
      return { ...p };
    });
  }

  renamePage(pageId: string, title: string): Promise<void> {
    return this.#op(async () => {
      const { course, page } = this.#locate(pageId);
      page.title = title;
      await this.#writeCourse(course);
    });
  }

  movePage(pageId: string, toIndex: number): Promise<void> {
    return this.#op(async () => {
      const { course, page } = this.#locate(pageId);
      course.pages = course.pages.filter((p) => p !== page);
      course.pages.splice(Math.max(0, Math.min(toIndex, course.pages.length)), 0, page);
      await this.#writeCourse(course);
    });
  }

  /**
   * Destination list first, then the file, then the source list. A crash after the first
   * write leaves the page where it was (the destination's entry has no file and is dropped);
   * after the second, it is in the destination (the source's entry has no file). The title
   * survives either way.
   */
  movePageTo(pageId: string, courseId: string): Promise<void> {
    return this.#op(async () => {
      const { course: src, page } = this.#locate(pageId);
      const dest = this.#writable(courseId);
      if (dest === src) return;
      dest.pages.push(page);
      src.pages = src.pages.filter((p) => p !== page);
      await this.#writeCourse(dest);
      await this.store.move(pageFile(src.id, pageId), pageFile(dest.id, pageId));
      await this.#moveAssets(src.id, pageId, assetDir(dest.id, pageId));
      await this.#writeCourse(src);
    });
  }

  /**
   * A copy of a page next to it, titled "… (copy)". The new file first (a crash then leaves
   * it to be adopted as a recovered page), then the course list.
   */
  duplicatePage(pageId: string): Promise<PageEntry> {
    return this.#op(async () => {
      const { course, page } = this.#locate(pageId);
      const text = await this.store.read(pageFile(course.id, pageId));
      if (text === null) throw new Error(`The page "${page.title}" has no file to copy`);
      const now = this.now();
      const copy: PageEntry = { id: newId(), title: `${page.title} (copy)`, created: now.toISOString(), edited: now.getTime() };
      await this.#copyAssets(course.id, pageId, copy.id);
      await this.store.write(pageFile(course.id, copy.id), text);
      course.pages.splice(course.pages.indexOf(page) + 1, 0, copy);
      await this.#writeCourse(course);
      return { ...copy };
    });
  }

  /** The file goes to trash/ first, then the course forgets it. */
  deletePage(pageId: string): Promise<void> {
    return this.#op(async () => {
      const { course } = this.#locate(pageId);
      await this.store.move(pageFile(course.id, pageId), trashName(`page-${pageId}.json`, null, this.now()));
      await this.#moveAssets(course.id, pageId, trashName(`page-${pageId}.assets`, null, this.now()));
      course.pages = course.pages.filter((p) => p.id !== pageId);
      await this.#writeCourse(course);
    });
  }

  /** The most recently edited page; when there is none, a course "My notes" with one empty page. */
  ensurePage(): Promise<PageEntry> {
    return this.#op(async () => {
      const recent = this.mostRecent();
      if (recent) return recent;
      const c = this.#courses.find((x) => x.name === "My notes" && !x.readonly) ?? (await this.#createCourse("My notes"));
      return this.#createPage(c.id, localDateKey(this.now()));
    });
  }

  /** Where a note's images and PDFs are kept. */
  assetDirOf(pageId: string): string {
    for (const c of this.#courses) if (c.pages.some((p) => p.id === pageId)) return assetDir(c.id, pageId);
    throw new Error(`No page ${pageId}`);
  }

  // ---------- internals ----------

  async #hasAssets(courseId: string, pageId: string): Promise<boolean> {
    return (await this.store.list(pagesDir(courseId))).some((e) => e.dir && e.name === `${pageId}.assets`);
  }

  /** Moves a note's files folder along with it (when it has one). */
  async #moveAssets(courseId: string, pageId: string, to: string): Promise<void> {
    if (await this.#hasAssets(courseId, pageId)) await this.store.move(assetDir(courseId, pageId), to);
  }

  async #copyAssets(courseId: string, from: string, to: string): Promise<void> {
    if (!(await this.#hasAssets(courseId, from))) return;
    for (const e of await this.store.list(assetDir(courseId, from))) {
      if (e.dir) continue;
      const data = await this.store.readBytes(`${assetDir(courseId, from)}/${e.name}`);
      if (data) await this.store.writeBytes(`${assetDir(courseId, to)}/${e.name}`, data);
    }
  }

  /**
   * Runs a change under the lock. If any write fails, the model is reloaded (and healed)
   * from disk, so it never claims a state the files don't have: a save after a failed
   * move must go where the page's file really is.
   */
  #op<T>(fn: () => Promise<T>): Promise<T> {
    return this.exclusive(async () => {
      try {
        return await fn();
      } catch (e) {
        const before = this.#courses;
        this.#courses = [];
        try {
          await this.#load();
        } catch {
          this.#courses = before;
        }
        throw e;
      }
    });
  }

  #writable(courseId: string): Course {
    const c = this.#courses.find((x) => x.id === courseId);
    if (!c) throw new Error(`No course ${courseId}`);
    if (c.readonly) throw new Error(`"${c.name}" was made by a newer Vellum and cannot be changed`);
    return c;
  }

  #locate(pageId: string): { course: Course; page: PageEntry } {
    for (const course of this.#courses) {
      const page = course.pages.find((p) => p.id === pageId);
      if (page) {
        this.#writable(course.id);
        return { course, page };
      }
    }
    throw new Error(`No page ${pageId}`);
  }

  /** course.json first (the folder then exists and would be adopted), then the order. */
  async #createCourse(name: string): Promise<Course> {
    const c: Course = { id: newId(), name, pages: [], readonly: false };
    await this.#writeCourse(c);
    this.#courses.push(c);
    await this.#writeRoot();
    return structuredClone(c);
  }

  /** The page file first (it would be adopted as "Recovered page"), then the course. */
  async #createPage(courseId: string, title: string): Promise<PageEntry> {
    const c = this.#writable(courseId);
    const now = this.now();
    const p: PageEntry = { id: newId(), title, created: now.toISOString(), edited: now.getTime() };
    await this.store.write(pageFile(c.id, p.id), serializePage(emptyPage(p.id, this.paperSize)));
    c.pages.push(p);
    await this.#writeCourse(c);
    return { ...p };
  }

  async #writeCourse(c: Course): Promise<void> {
    const body = { version: COURSE_VERSION, name: c.name, ...(c.cloth ? { cloth: c.cloth } : {}), pages: c.pages.map(({ id, title, created }) => ({ id, title, created })) };
    await this.store.write(courseFile(c.id), JSON.stringify(body, null, 1));
  }

  async #writeRoot(): Promise<void> {
    await this.store.write(ROOT, JSON.stringify({ version: ROOT_VERSION, courses: this.#courses.map((c) => c.id) }, null, 1));
  }

  /** Moves an unreadable file into trash/ as it is (exact bytes kept) before anything replaces it. */
  async #setAside(path: string, name: string, what: string): Promise<void> {
    await this.store.move(path, trashName(name, "unreadable", this.now()));
    this.notices.push(`Couldn't read ${what}; it was moved to the trash folder.`);
  }

  async #load(): Promise<void> {
    // A folder from before the rename to Vellum: keep its course list under the new name.
    if ((await this.store.read(ROOT)) === null && (await this.store.read(LEGACY_ROOT)) !== null) {
      await this.store.move(LEGACY_ROOT, ROOT);
    }
    const root = await readJson(this.store, ROOT);
    let order: string[] = [];
    if (root.kind === "ok") {
      if (version(root.value) > ROOT_VERSION) throw new NewerFormatError();
      if (Array.isArray(root.value.courses)) order = root.value.courses.filter((x): x is string => typeof x === "string");
    } else if (root.kind === "unreadable") {
      await this.#setAside(ROOT, "vellum.json", "the course list");
    }

    const dirs = (await this.store.list(COURSES)).filter((e) => e.dir).map((e) => e.name);
    const present = new Set(dirs);
    const ids = [...new Set(order)].filter((id) => present.has(id));
    for (const d of dirs.sort()) if (!ids.includes(d)) ids.push(d);
    let rootChanged = root.kind !== "ok" || ids.length !== order.length || ids.some((id, i) => id !== order[i]);

    for (const id of ids) {
      const c = await this.#loadCourse(id);
      if (c) this.#courses.push(c);
      else rootChanged = true;
    }
    await this.#splitDuplicates();
    await this.#gatherAssets();
    if (rootChanged) await this.#writeRoot();
  }

  /**
   * A note's files folder found in another notebook (a move that failed half way) is moved to
   * where the note is. One that already has a folder keeps it; the stray stays put.
   */
  async #gatherAssets(): Promise<void> {
    const owner = new Map<string, string>();
    for (const c of this.#courses) for (const p of c.pages) owner.set(p.id, c.id);
    for (const c of this.#courses) {
      if (c.readonly) continue;
      for (const e of await this.store.list(pagesDir(c.id))) {
        if (!e.dir || !e.name.endsWith(".assets")) continue;
        const pid = e.name.slice(0, -".assets".length);
        const home = owner.get(pid);
        if (!home || home === c.id) continue;
        try {
          await this.store.move(assetDir(c.id, pid), assetDir(home, pid));
        } catch {
          // The note's own folder exists, or the move failed: leave both for now.
        }
      }
    }
  }

  /**
   * The same page id in two courses (a course folder copied in Explorer, or an older
   * interrupted move): the most recently edited copy keeps the id, every other copy gets
   * a new id and " (copy)" in its title. Both keep their ink; nothing is overwritten.
   */
  async #splitDuplicates(): Promise<void> {
    const seen = new Map<string, Course[]>();
    for (const c of this.#courses) for (const p of c.pages) seen.set(p.id, [...(seen.get(p.id) ?? []), c]);
    for (const [pid, holders] of seen) {
      if (holders.length < 2) continue;
      const edited = (c: Course) => c.pages.find((p) => p.id === pid)!.edited;
      const keep = holders.reduce((a, b) => (edited(b) > edited(a) ? b : a));
      for (const c of holders) {
        if (c === keep || c.readonly) continue;
        const page = c.pages.find((p) => p.id === pid)!;
        const fresh = newId();
        await this.store.move(pageFile(c.id, pid), pageFile(c.id, fresh));
        await this.#moveAssets(c.id, pid, assetDir(c.id, fresh));
        page.id = fresh;
        page.title = `${page.title} (copy)`;
        await this.#writeCourse(c);
        this.notices.push(`Two courses held the same page; the older copy is now "${page.title}" in "${c.name}".`);
      }
    }
  }

  /** null when the folder holds nothing worth keeping (no course file and no pages). */
  async #loadCourse(id: string): Promise<Course | null> {
    const files = new Map<string, number>();
    for (const e of await this.store.list(pagesDir(id))) {
      if (!e.dir && e.name.endsWith(".json")) files.set(e.name.slice(0, -".json".length), e.mtime);
    }
    const read = await readJson(this.store, courseFile(id));
    const listed: { id: string; title: string; created: string }[] = [];
    let name = "Recovered course";
    let cloth: Cloth | undefined;
    let changed = read.kind !== "ok";

    if (read.kind === "missing" && files.size === 0) return null;
    if (read.kind === "unreadable") await this.#setAside(courseFile(id), `course-${id}.json`, `the course file of "${id}"`);
    if (read.kind === "ok") {
      const o = read.value;
      name = str(o.name, "Untitled course");
      if (isCloth(o.cloth)) cloth = o.cloth;
      for (const p of Array.isArray(o.pages) ? o.pages : []) {
        const e = (typeof p === "object" && p !== null ? p : {}) as Json;
        if (typeof e.id !== "string" || listed.some((x) => x.id === e.id)) continue;
        listed.push({ id: e.id, title: str(e.title, "Untitled"), created: str(e.created, new Date(0).toISOString()) });
      }
      if (version(o) > COURSE_VERSION) {
        const pages = listed.filter((p) => files.has(p.id)).map((p) => ({ ...p, edited: files.get(p.id)! }));
        return { id, name, pages, readonly: true, ...(cloth ? { cloth } : {}) };
      }
    }

    const pages: PageEntry[] = [];
    for (const p of listed) {
      if (files.has(p.id)) pages.push({ ...p, edited: files.get(p.id)! });
      else changed = true;
    }
    for (const [pid, mtime] of files) {
      if (pages.some((p) => p.id === pid)) continue;
      pages.push({ id: pid, title: "Recovered page", created: new Date(mtime || this.now().getTime()).toISOString(), edited: mtime });
      changed = true;
    }
    const c: Course = { id, name, pages, readonly: false, ...(cloth ? { cloth } : {}) };
    if (changed) await this.#writeCourse(c);
    return c;
  }
}
