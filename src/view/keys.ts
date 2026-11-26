// Keyboard (and tablet-button) shortcuts -> notebook actions. Every action is a
// single press: the tablet buttons do not send separate key-down/up events.
export type Action =
  | { kind: "undo" }
  | { kind: "redo" }
  | { kind: "advance" }
  | { kind: "newLine" }
  | { kind: "toggleMode" }
  | { kind: "toggleEraser" }
  | { kind: "toggleLasso" }
  | { kind: "pen"; index: number }
  | { kind: "penLab" }
  | { kind: "zoom"; delta: number }
  /** dx in box widths, dy in lines. */
  | { kind: "move"; dx: number; dy: number }
  | { kind: "deleteSelection" }
  | { kind: "escape" };

export interface KeyInput {
  key: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  /** tagName of the event target, to ignore typing in fields. */
  targetTag?: string;
  /** `type` of an input target; sliders and checkboxes do not take typed text. */
  targetType?: string;
}

const NON_TEXT_INPUTS = new Set(["range", "checkbox", "radio", "color", "button", "submit", "reset"]);

function typingInField(k: KeyInput): boolean {
  const tag = k.targetTag?.toUpperCase();
  if (tag === "SELECT" || tag === "TEXTAREA") return true;
  return tag === "INPUT" && !NON_TEXT_INPUTS.has((k.targetType ?? "text").toLowerCase());
}

/** Keys that must never reach the page even when they do nothing here (they would click a focused button). */
export function mustPrevent(a: Action): boolean {
  return a.kind === "newLine" || a.kind === "advance";
}

export function actionFor(k: KeyInput): Action | null {
  if (typingInField(k)) return null;
  if (k.altKey || k.metaKey) return null;
  const key = k.key.length === 1 ? k.key.toLowerCase() : k.key;

  if (k.ctrlKey) {
    if (key === "z") return k.shiftKey ? { kind: "redo" } : { kind: "undo" };
    if (key === "y") return { kind: "redo" };
    return null;
  }

  switch (key) {
    case " ":
      return { kind: "advance" };
    case "Enter":
      return { kind: "newLine" };
    case "m":
      return { kind: "toggleMode" };
    case "x":
      return { kind: "toggleEraser" };
    case "l":
      return { kind: "toggleLasso" };
    case "p":
      return { kind: "penLab" };
    case "q":
    case "+":
    case "=":
      return { kind: "zoom", delta: 0.25 };
    case "e":
    case "-":
      return { kind: "zoom", delta: -0.25 };
    case "a":
    case "ArrowLeft":
      return { kind: "move", dx: -0.3, dy: 0 };
    case "d":
    case "ArrowRight":
      return { kind: "move", dx: 0.3, dy: 0 };
    case "w":
    case "ArrowUp":
      return { kind: "move", dx: 0, dy: -1 };
    case "s":
    case "ArrowDown":
      return { kind: "move", dx: 0, dy: 1 };
    case "Delete":
    case "Backspace":
      return { kind: "deleteSelection" };
    case "Escape":
      return { kind: "escape" };
  }
  if (/^[1-9]$/.test(key)) return { kind: "pen", index: Number(key) - 1 };
  return null;
}
