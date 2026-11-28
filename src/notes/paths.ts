// Where everything lives inside the notes folder. Names are ids, never titles.
export const ROOT = "vellum.json";
/** The course list's name from when the app was called pcnotes; renamed to ROOT on load. */
export const LEGACY_ROOT = "pcnotes.json";
export const PENS = "pens.json";
export const SETTINGS = "settings.json";
export const COURSES = "courses";
export const TRASH = "trash";

export const courseDir = (c: string) => `${COURSES}/${c}`;
export const courseFile = (c: string) => `${COURSES}/${c}/course.json`;
export const pagesDir = (c: string) => `${COURSES}/${c}/pages`;
export const pageFile = (c: string, p: string) => `${COURSES}/${c}/pages/${p}.json`;
/** A note's images and PDFs, in a folder beside its file. */
export const assetDir = (c: string, p: string) => `${COURSES}/${c}/pages/${p}.assets`;
export const assetPath = (c: string, p: string, name: string) => `${assetDir(c, p)}/${name}`;

/** A file's name from its content (the same image pasted twice is kept once): 16 hex digits of its SHA-256. */
export async function assetName(data: Uint8Array, ext: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource));
  const hex = Array.from(hash.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex}.${ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin"}`;
}

/** A unique place in trash/ for `name`, e.g. trash/2026-11-26T10-04-05-123-unreadable-course.json. */
export function trashName(name: string, tag: string | null, now: Date): string {
  const stamp = now.toISOString().replace(/[:.]/g, "-").replace(/Z$/, "");
  return `${TRASH}/${stamp}${tag ? `-${tag}` : ""}-${name}`;
}

/** Short random id: 10 characters of [a-z0-9]. */
export function newId(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}
