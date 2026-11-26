// In-memory pen preset store. Built-ins are read-only; user presets serialise to JSON.
import { BUILTINS } from "./builtins";
import { newId, parsePresets } from "./parse";
import type { PenPreset } from "./types";

export interface PresetStore {
  /** Built-ins first, then user presets in creation order. */
  list(): PenPreset[];
  get(id: string): PenPreset | undefined;
  duplicate(id: string, name: string): PenPreset;
  update(p: PenPreset): void;
  rename(id: string, name: string): void;
  remove(id: string): void;
  /** JSON array of user presets only. */
  serialize(): string;
}

export function createPresetStore(saved: string | null): PresetStore {
  let parsed: unknown = [];
  try {
    parsed = saved === null ? [] : JSON.parse(saved);
  } catch {
    parsed = [];
  }
  const user = new Map<string, PenPreset>();
  for (const p of parsePresets(parsed)) user.set(p.id, p);

  const builtin = (id: string) => BUILTINS.find((b) => b.id === id);
  const mustBeUser = (id: string): PenPreset => {
    if (builtin(id)) throw new Error(`Built-in pen ${id} is read-only`);
    const p = user.get(id);
    if (!p) throw new Error(`No pen ${id}`);
    return p;
  };

  return {
    list: () => [...BUILTINS, ...user.values()],
    get: (id) => builtin(id) ?? user.get(id),
    duplicate(id, name) {
      const src = builtin(id) ?? user.get(id);
      if (!src) throw new Error(`No pen ${id}`);
      const copy: PenPreset = { ...structuredClone(src), id: newId(), name, builtin: false };
      user.set(copy.id, copy);
      return copy;
    },
    update(p) {
      mustBeUser(p.id);
      user.set(p.id, { ...structuredClone(p), builtin: false });
    },
    rename(id, name) {
      user.set(id, { ...mustBeUser(id), name });
    },
    remove(id) {
      mustBeUser(id);
      user.delete(id);
    },
    serialize: () => JSON.stringify([...user.values()]),
  };
}
