// Choosing and remembering the notes folder, and telling what kind of folder a pick is.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { createBrowserStore } from "./browserStore";
import { LEGACY_ROOT, ROOT } from "./paths";
import { toStoreError, type NotesStore } from "./store";
import { createTauriStore } from "./tauriStore";

/** vellum: holds vellum.json (or pcnotes.json from before the rename). new: empty, or only leftovers of an unfinished setup. other: unrelated files. */
export type FolderKind = "vellum" | "new" | "other";

const LEFTOVERS = new Set(["courses", "trash", "pens.json", "settings.json", ".vellum-probe", ".pcnotes-probe"]);

export function classifyFolder(names: string[]): FolderKind {
  if (names.includes(ROOT) || names.includes(LEGACY_ROOT)) return "vellum";
  return names.every((n) => LEFTOVERS.has(n) || n.endsWith(".tmp")) ? "new" : "other";
}

export interface FolderHost {
  /** The remembered folder, or null before the first pick. */
  current(): Promise<string | null>;
  /** Shows the folder picker; null when cancelled. */
  choose(): Promise<string | null>;
  /** Top-level names in a folder; throws StoreError "missing" when it does not exist. */
  entries(path: string): Promise<string[]>;
  /** Remembers `path` as the notes folder (creating it if needed). */
  use(path: string): Promise<void>;
  /** The store for the folder in use. */
  store(): NotesStore;
  join(path: string, name: string): string;
}

function tauriHost(): FolderHost {
  const store = createTauriStore();
  return {
    current: () => invoke<string | null>("notes_dir_get"),
    async choose() {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const r = await open({ directory: true, multiple: false, title: "Choose your notes folder" });
      return typeof r === "string" ? r : null;
    },
    async entries(path) {
      try {
        return await invoke<string[]>("folder_entries", { path });
      } catch (e) {
        throw toStoreError(e);
      }
    },
    async use(path) {
      try {
        await invoke("notes_dir_set", { path });
      } catch (e) {
        throw toStoreError(e);
      }
    },
    store: () => store,
    join: (path, name) => `${path.replace(/[\\/]+$/, "")}\\${name}`,
  };
}

/** Dev only: one fixed "folder" inside localStorage. */
function browserHost(): FolderHost {
  const FOLDER_KEY = "vellum.dev.folder";
  let folder = localStorage.getItem(FOLDER_KEY);
  const prefix = () => `vellum.dev.files.${folder ?? ""}/`;
  let store = createBrowserStore(prefix());
  return {
    current: async () => folder,
    choose: async () => "browser",
    async entries(path) {
      const names = new Set<string>();
      const pre = `vellum.dev.files.${path}/`;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k?.startsWith(pre) && !k.includes("\u0000")) names.add(k.slice(pre.length).split("/")[0]!);
      }
      return [...names];
    },
    async use(path) {
      folder = path;
      localStorage.setItem(FOLDER_KEY, path);
      store = createBrowserStore(prefix());
    },
    store: () => store,
    join: (path, name) => `${path}/${name}`,
  };
}

export function createFolderHost(): FolderHost {
  return isTauri() ? tauriHost() : browserHost();
}
