// Setting up a new notes folder, importing what the app kept in localStorage before,
// and reading the app files (pens, settings) without ever saving over an unreadable one.
import { readPage, serializePage } from "../doc/serialize";
import { COURSE_VERSION, ROOT_VERSION } from "./library";
import { PENS, ROOT, SETTINGS, courseFile, pageFile, trashName } from "./paths";
import type { NotesStore } from "./store";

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

/**
 * Copies the old day pages, pens and settings into the folder. Ids come from the source,
 * so running it again after a crash overwrites its own partial files instead of adding
 * copies. localStorage is only read, never changed. Returns the courses it made.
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
    await store.write(pageFile(IMPORTED_COURSE, id), serializePage(read.page));
    pages.push({ id, title: date, created: `${date}T00:00:00.000Z` });
  }
  if (pages.length) {
    await store.write(courseFile(IMPORTED_COURSE), JSON.stringify({ version: COURSE_VERSION, name: "Imported", pages }, null, 1));
  }
  const pens = local.get("pcnotes.pens");
  if (parses(pens)) await store.write(PENS, pens);
  const settings = local.get("pcnotes.settings");
  if (parses(settings)) await store.write(SETTINGS, settings);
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
    await store.write(pageFile(FIRST_COURSE, FIRST_PAGE), serializePage({ id: FIRST_PAGE, strokes: [] }));
    const title = created.slice(0, 10);
    const body = { version: COURSE_VERSION, name: "My notes", pages: [{ id: FIRST_PAGE, title, created }] };
    await store.write(courseFile(FIRST_COURSE), JSON.stringify(body, null, 1));
    courses.push(FIRST_COURSE);
  }
  await store.write(ROOT, JSON.stringify({ version: ROOT_VERSION, courses }, null, 1));
}

/**
 * The text of a JSON app file, or null when it is missing or unreadable. An unreadable
 * file is copied to trash/ (and a notice added) before the app may save over it.
 */
export async function readJsonFile(store: NotesStore, path: string, notices: string[], now: () => Date = () => new Date()): Promise<string | null> {
  const text = await store.read(path);
  if (text === null) return null;
  if (parses(text)) return text;
  await store.write(trashName(path, "unreadable", now()), text);
  notices.push(`Couldn't read ${path}; a copy is in the trash folder and defaults are used.`);
  return null;
}
