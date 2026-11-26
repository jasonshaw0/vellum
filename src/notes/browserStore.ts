// Notes folder kept in localStorage, so `npm run dev` in a plain browser still works.
// Development only: the real app always uses files.
import { StoreError, type Entry, type NotesStore } from "./store";

export function createBrowserStore(prefix: string): NotesStore {
  const key = (p: string) => `${prefix}${p}`;
  const paths = () => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(prefix) && !k.endsWith("\u0000mtime")) out.push(k.slice(prefix.length));
    }
    return out;
  };
  const put = (p: string, text: string) => {
    try {
      localStorage.setItem(key(p), text);
      localStorage.setItem(`${key(p)}\u0000mtime`, String(Date.now()));
    } catch {
      throw new StoreError("full", "full: browser storage is full");
    }
  };
  const drop = (p: string) => {
    localStorage.removeItem(key(p));
    localStorage.removeItem(`${key(p)}\u0000mtime`);
  };

  return {
    async read(path) {
      return localStorage.getItem(key(path));
    },
    async write(path, text) {
      put(path, text);
    },
    async list(dir) {
      const pre = dir ? `${dir}/` : "";
      const out = new Map<string, Entry>();
      for (const p of paths()) {
        if (!p.startsWith(pre)) continue;
        const rest = p.slice(pre.length);
        const slash = rest.indexOf("/");
        const name = slash < 0 ? rest : rest.slice(0, slash);
        const mtime = Number(localStorage.getItem(`${key(p)}\u0000mtime`)) || 0;
        out.set(name, { name, dir: slash >= 0, mtime: Math.max(out.get(name)?.mtime ?? 0, mtime) });
      }
      return [...out.values()];
    },
    async move(from, to) {
      const all = paths();
      if (all.some((p) => p === to || p.startsWith(`${to}/`))) throw new StoreError("other", `other: ${to} already exists`);
      const moving = all.filter((p) => p === from || p.startsWith(`${from}/`));
      if (!moving.length) throw new StoreError("missing", `missing: ${from}`);
      for (const p of moving) {
        put(to + p.slice(from.length), localStorage.getItem(key(p)) ?? "");
        drop(p);
      }
    },
  };
}
