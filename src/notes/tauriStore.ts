// Notes folder on disk, through the Rust commands in src-tauri/src/notes.rs.
import { invoke } from "@tauri-apps/api/core";
import { StoreError, toStoreError, type Entry, type NotesStore } from "./store";

async function call<T>(cmd: string, args: Record<string, unknown> | Uint8Array, options?: { headers: Record<string, string> }): Promise<T> {
  try {
    return await invoke<T>(cmd, args as Record<string, unknown>, options);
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
    async readBytes(path) {
      // Raw bytes over IPC (no JSON number arrays); a missing file comes back as the error "missing".
      try {
        return new Uint8Array(await call<ArrayBuffer>("notes_read_bytes", { path }));
      } catch (e) {
        if (e instanceof StoreError && e.code === "missing") return null;
        throw e;
      }
    },
    writeBytes: (path, data) => call<void>("notes_write_bytes", data as unknown as Record<string, unknown>, { headers: { path: encodeURIComponent(path) } }),
  };
}
