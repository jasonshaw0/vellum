import type { KeyBindings } from "../keys/binding";

export type PaperPattern = "blank" | "ruled" | "grid" | "dots";

export interface PaperSettings {
  pattern: PaperPattern;
  paperColor: string;
  lineColor: string;
  lineStrength: number;
  spacing: number;
  marginLine: boolean;
}

export interface WritingSettings {
  stripLines: number;
  stripHeight: number;
  advanceZone: number;
  advanceStep: number;
  advanceOnLift: boolean;
}

export interface ToolSettings {
  pinned: string[];
  known: string[];
  eraserRadius: number;
  recentColors: string[];
}

export interface AppearanceSettings {
  theme: "dark" | "light";
  tuckDelayMs: number;
  showStatus: boolean;
}

export interface Settings {
  version: 1;
  paper: PaperSettings;
  writing: WritingSettings;
  keys: KeyBindings;
  tools: ToolSettings;
  appearance: AppearanceSettings;
}
