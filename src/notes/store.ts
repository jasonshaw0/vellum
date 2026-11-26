// The notes folder as seen by the app: a few file operations on paths relative to it.
// Implementations: Tauri (real files), memory (tests), browser localStorage (npm run dev).

export interface Entry {
  name: string;
  dir: boolean;
  /** Modification time in ms since the epoch (0 when unknown). */
  mtime: number;
}

export interface NotesStore {
  /** null when the file does not exist; throws StoreError on any other failure. */
  read(path: string): Promise<string | null>;
  /** Atomic: the file holds either the old or the new text, never a mix. Throws StoreError. */
  write(path: string, text: string): Promise<void>;
  /** Entries directly in `dir`; [] when it does not exist. */
  list(dir: string): Promise<Entry[]>;
  /** Moves a file or folder; throws when `to` already exists. */
  move(from: string, to: string): Promise<void>;
}

export type StoreErrorCode = "missing" | "full" | "denied" | "notes" | "other";

export class StoreError extends Error {
  constructor(
    readonly code: StoreErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "StoreError";
  }
}

const CODES: StoreErrorCode[] = ["missing", "full", "denied", "notes", "other"];

/** Turns "<code>: message" from the Rust side into a StoreError. */
export function toStoreError(e: unknown): StoreError {
  if (e instanceof StoreError) return e;
  const s = String(e instanceof Error ? e.message : e);
  const code = s.slice(0, s.indexOf(":")) as StoreErrorCode;
  return new StoreError(CODES.includes(code) ? code : "other", s);
}

/** Why a save failed, in a few words for the "Not saved" pill. */
export function errorReason(e: unknown): string {
  switch (toStoreError(e).code) {
    case "missing":
    case "notes":
      return "notes folder missing";
    case "full":
      return "disk is full";
    case "denied":
      return "no permission to write";
    default:
      return "could not write";
  }
}
