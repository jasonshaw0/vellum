import { DEFAULT_SETTINGS } from "../../settings/defaults";
import { parseSettings } from "../../settings/parse";
import type { Settings } from "../../settings/types";
import { load, save } from "../storage";

const KEY = "pcnotes.settings";

function read(): Settings {
  try {
    return parseSettings(JSON.parse(load(KEY) ?? "null"));
  } catch {
    return parseSettings(null);
  }
}

export function createSettingsStore() {
  const current: Settings = $state(read());

  function persist(): void {
    save(KEY, JSON.stringify($state.snapshot(current)));
  }

  return {
    get current(): Settings {
      return current;
    },
    update(fn: (s: Settings) => void): void {
      fn(current);
      persist();
    },
    reset(section: keyof Omit<Settings, "version">): void {
      Object.assign(current, { [section]: structuredClone(DEFAULT_SETTINGS[section]) });
      persist();
    },
  };
}

export type SettingsStore = ReturnType<typeof createSettingsStore>;
