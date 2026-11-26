// Setting up a new notes folder, importing what the app kept in localStorage before,
// and reading the app files (pens, settings) without ever saving over an unreadable one.
import { readPage, serializePage } from "../doc/serialize";
import { COURSE_VERSION, ROOT_VERSION } from "./library";
import { PENS, ROOT, SETTINGS, courseFile, pageFile, trashName } from "./paths";
import { toStoreError, type NotesStore } from "./store";

/** What localStorage holds (a plain object in tests). */
export interface LocalData {
  keys(): string[];
  get(key: string): string | null;
}

export function browserLocalData(): LocalData {
  return {
    keys() {
      const out: string[] = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k !== null) out.push(k);
        }
      } catch {
        // storage unavailable: nothing to import
      }
      return out;
    },
    get(key) {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
  };
}

const DAY_KEY = /^pcnotes\.page\.(\d{4}-\d{2}-\d{2})$/;
export const IMPORTED_COURSE = "imported";
const FIRST_COURSE = "my-notes";
const FIRST_PAGE = "first-page";

const parses = (text: string | null): text is string => {
  if (text === null) return false;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

/** Writes `text` only where nothing exists yet: setup never replaces a file. */
async function create(store: NotesStore, path: string, text: string): Promise<void> {
  if ((await store.read(path).catch(() => "exists")) === null) await store.write(path, text);
}

/**
 * Copies the old day pages, pens and settings into the folder. Ids come from the source
 * and existing files are never replaced, so running it again after a crash only fills in
 * what is missing. localStorage is only read, never changed. Returns the courses it made.
 */
export async function importLocalStorage(store: NotesStore, local: LocalData): Promise<string[]> {
  const days = local
    .keys()
    .map((k) => DAY_KEY.exec(k)?.[1])
    .filter((d): d is string => d !== undefined)
    .sort();
  const pages: { id: string; title: string; created: string }[] = [];
  for (const date of days) {
    const id = `day-${date}`;
    const read = readPage(local.get(`pcnotes.page.${date}`) ?? "", id);
    if (read.kind === "unreadable" || read.page.strokes.length === 0) continue;
    await create(store, pageFile(IMPORTED_COURSE, id), serializePage(read.page));
    pages.push({ id, title: date, created: `${date}T00:00:00.000Z` });
  }
  if (pages.length) {
    await create(store, courseFile(IMPORTED_COURSE), JSON.stringify({ version: COURSE_VERSION, name: "Imported", pages }, null, 1));
  }
  const pens = local.get("pcnotes.pens");
  if (parses(pens)) await create(store, PENS, pens);
  const settings = local.get("pcnotes.settings");
  if (parses(settings)) await create(store, SETTINGS, settings);
  return pages.length ? [IMPORTED_COURSE] : [];
}

/**
 * Lays out a new folder. pcnotes.json is written last: until it exists the folder still
 * counts as new, so an interrupted setup simply runs again.
 */
export async function setupFolder(store: NotesStore, local: LocalData, now: () => Date = () => new Date()): Promise<void> {
  const courses = await importLocalStorage(store, local);
  if (!courses.length) {
    const created = now().toISOString();
    await create(store, pageFile(FIRST_COURSE, FIRST_PAGE), serializePage({ id: FIRST_PAGE, strokes: [] }));
    const title = created.slice(0, 10);
    const body = { version: COURSE_VERSION, name: "My notes", pages: [{ id: FIRST_PAGE, title, created }] };
    await create(store, courseFile(FIRST_COURSE), JSON.stringify(body, null, 1));
    courses.push(FIRST_COURSE);
  }
  await store.write(ROOT, JSON.stringify({ version: ROOT_VERSION, courses }, null, 1));
}

/**
 * The text of a JSON app file, or null when it is missing or unreadable. An unreadable
 * file is moved to trash/ as it is (and a notice added) before the app may save over it.
 */
export async function readJsonFile(store: NotesStore, path: string, notices: string[], now: () => Date = () => new Date()): Promise<string | null> {
  let text: string | null;
  try {
    text = await store.read(path);
  } catch (e) {
    if (toStoreError(e).code !== "unreadable") throw e;
    text = ""; // not text at all: set aside below
  }
  if (text === null) return null;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (parses(text)) return text; // pens.json is an array, settings.json an object
  await store.move(path, trashName(path, "unreadable", now()));
  notices.push(`Couldn't read ${path}; it was moved to the trash folder and defaults are used.`);
  return null;
}
