export type ActionId =
  | "undo"
  | "redo"
  | "advance"
  | "newLine"
  | "toggleMode"
  | "focus"
  | "prevSheet"
  | "nextSheet"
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
  | "calculator"
  | "zoomIn"
  | "zoomOut"
  | "moveLeft"
  | "moveRight"
  | "moveUp"
  | "moveDown"
  | "deleteSelection"
  | "applyPen"
  | "copy"
  | "cut"
  | "paste"
  | "duplicate"
  | "sizeUp"
  | "sizeDown"
  | "size1"
  | "size2"
  | "size3"
  | "size4"
  | "size5"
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
  { id: "advance", label: "Advance the strip", group: "Writing" },
  { id: "newLine", label: "New line", group: "Writing" },
  { id: "toggleMode", label: "Writing strip on/off", group: "Writing" },
  { id: "focus", label: "Focus on/off", group: "Writing" },
  { id: "prevSheet", label: "Previous sheet", group: "Writing" },
  { id: "nextSheet", label: "Next sheet", group: "Writing" },
  { id: "slot1", label: "Tool 1 in the case", group: "Tools" },
  { id: "slot2", label: "Tool 2 in the case", group: "Tools" },
  { id: "slot3", label: "Tool 3 in the case", group: "Tools" },
  { id: "slot4", label: "Tool 4 in the case", group: "Tools" },
  { id: "slot5", label: "Tool 5 in the case", group: "Tools" },
  { id: "slot6", label: "Tool 6 in the case", group: "Tools" },
  { id: "slot7", label: "Tool 7 in the case", group: "Tools" },
  { id: "slot8", label: "Tool 8 in the case", group: "Tools" },
  { id: "slot9", label: "Tool 9 in the case", group: "Tools" },
  { id: "eraser", label: "Eraser on/off (the first in the case)", group: "Tools" },
  { id: "lasso", label: "Lasso on/off (the first in the case)", group: "Tools" },
  { id: "sizeUp", label: "Thicker", group: "Tools" },
  { id: "sizeDown", label: "Thinner", group: "Tools" },
  { id: "size1", label: "Width preset 1", group: "Tools" },
  { id: "size2", label: "Width preset 2", group: "Tools" },
  { id: "size3", label: "Width preset 3", group: "Tools" },
  { id: "size4", label: "Width preset 4", group: "Tools" },
  { id: "size5", label: "Width preset 5", group: "Tools" },
  { id: "applyPen", label: "Apply pen to selection", group: "Tools" },
  { id: "copy", label: "Copy selection", group: "Tools" },
  { id: "cut", label: "Cut selection", group: "Tools" },
  { id: "paste", label: "Paste", group: "Tools" },
  { id: "duplicate", label: "Duplicate selection", group: "Tools" },
  { id: "deleteSelection", label: "Delete selection", group: "Tools" },
  { id: "showTools", label: "Fold or unfold the toolbar (Focus)", group: "Tools" },
  { id: "zoomIn", label: "Zoom in", group: "Box" },
  { id: "zoomOut", label: "Zoom out", group: "Box" },
  { id: "moveLeft", label: "Move left", group: "Box" },
  { id: "moveRight", label: "Move right", group: "Box" },
  { id: "moveUp", label: "Move up", group: "Box" },
  { id: "moveDown", label: "Move down", group: "Box" },
  { id: "pan", label: "Pan with pen (hold)", group: "Box", hold: true },
  { id: "library", label: "Notebooks sidebar", group: "App" },
  { id: "calculator", label: "Calculator", group: "App" },
  { id: "settings", label: "Settings", group: "App" },
  { id: "penLab", label: "Pen Lab", group: "App" },
];

export const ACTION_IDS: ActionId[] = ACTIONS.map((a) => a.id);

export const MAX_BINDINGS = 2;
