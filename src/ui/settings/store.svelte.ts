import { DEFAULT_SETTINGS } from "../../settings/defaults";
import { parseSettings } from "../../settings/parse";
import type { Settings } from "../../settings/types";

function read(saved: string | null): Settings {
  try {
    return parseSettings(JSON.parse(saved ?? "null"));
  } catch {
    return parseSettings(null);
  }
}

/** Settings from the notes folder's settings.json text; every change goes to `persist`. */
export function createSettingsStore(saved: string | null, persist: (json: string) => void) {
  const current: Settings = $state(read(saved));

  function save(): void {
    persist(JSON.stringify($state.snapshot(current)));
  }

  return {
    get current(): Settings {
      return current;
    },
    /** The settings as they would be saved. */
    serialize(): string {
      return JSON.stringify($state.snapshot(current));
    },
    update(fn: (s: Settings) => void): void {
      fn(current);
      save();
    },
    reset(section: keyof Omit<Settings, "version">): void {
      Object.assign(current, { [section]: structuredClone(DEFAULT_SETTINGS[section]) });
      save();
    },
  };
}

export type SettingsStore = ReturnType<typeof createSettingsStore>;
