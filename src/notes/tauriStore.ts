// Notes folder on disk, through the Rust commands in src-tauri/src/notes.rs.
import { invoke } from "@tauri-apps/api/core";
import { toStoreError, type Entry, type NotesStore } from "./store";

async function call<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw toStoreError(e);
  }
}

export function createTauriStore(): NotesStore {
  return {
    read: (path) => call<string | null>("notes_read", { path }),
    write: (path, text) => call<void>("notes_write", { path, text }),
    list: (path) => call<Entry[]>("notes_list", { path }),
    move: (from, to) => call<void>("notes_move", { from, to }),
  };
}
