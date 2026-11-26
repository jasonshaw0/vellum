export type ActionId =
  | "undo"
  | "redo"
  | "advance"
  | "newLine"
  | "toggleMode"
  | "showTools"
  | "eraser"
  | "lasso"
  | "slot1"
  | "slot2"
  | "slot3"
  | "slot4"
  | "slot5"
  | "slot6"
  | "slot7"
  | "slot8"
  | "slot9"
  | "penLab"
  | "settings"
  | "library"
  | "zoomIn"
  | "zoomOut"
  | "moveLeft"
  | "moveRight"
  | "moveUp"
  | "moveDown"
  | "deleteSelection"
  | "applyPen"
  | "pan";

export interface ActionInfo {
  id: ActionId;
  label: string;
  group: "Writing" | "Tools" | "Box" | "App";
  /** Held rather than pressed. */
  hold?: true;
}

export const ACTIONS: ActionInfo[] = [
  { id: "undo", label: "Undo", group: "Writing" },
  { id: "redo", label: "Redo", group: "Writing" },
  { id: "advance", label: "Advance", group: "Writing" },
  { id: "newLine", label: "New line", group: "Writing" },
  { id: "toggleMode", label: "Toggle mode", group: "Writing" },
  { id: "showTools", label: "Show tools", group: "Tools" },
  { id: "eraser", label: "Eraser", group: "Tools" },
  { id: "lasso", label: "Lasso", group: "Tools" },
  { id: "applyPen", label: "Apply pen to selection", group: "Tools" },
  { id: "slot1", label: "Tool slot 1", group: "Tools" },
  { id: "slot2", label: "Tool slot 2", group: "Tools" },
  { id: "slot3", label: "Tool slot 3", group: "Tools" },
  { id: "slot4", label: "Tool slot 4", group: "Tools" },
  { id: "slot5", label: "Tool slot 5", group: "Tools" },
  { id: "slot6", label: "Tool slot 6", group: "Tools" },
  { id: "slot7", label: "Tool slot 7", group: "Tools" },
  { id: "slot8", label: "Tool slot 8", group: "Tools" },
  { id: "slot9", label: "Tool slot 9", group: "Tools" },
  { id: "penLab", label: "Pen Lab", group: "App" },
  { id: "settings", label: "Settings", group: "App" },
  { id: "library", label: "Library", group: "App" },
  { id: "zoomIn", label: "Zoom in", group: "Box" },
  { id: "zoomOut", label: "Zoom out", group: "Box" },
  { id: "moveLeft", label: "Move left", group: "Box" },
  { id: "moveRight", label: "Move right", group: "Box" },
  { id: "moveUp", label: "Move up", group: "Box" },
  { id: "moveDown", label: "Move down", group: "Box" },
  { id: "deleteSelection", label: "Delete selection", group: "Tools" },
  { id: "pan", label: "Pan with pen (hold)", group: "Box", hold: true },
];

export const ACTION_IDS: ActionId[] = ACTIONS.map((a) => a.id);

export const MAX_BINDINGS = 2;
