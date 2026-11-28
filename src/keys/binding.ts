import type { KeyInput } from "../view/keys";
import { ACTION_IDS, type ActionId } from "./actions";

export interface Binding {
  key: string;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
}

export type KeyBindings = Record<ActionId, Binding[]>;

const MODIFIER_KEYS = new Set(["Control", "Alt", "Shift", "Meta"]);

export function normKey(key: string): string {
  if (key.length === 1) return key.toLowerCase();
  if (key === "Spacebar") return " ";
  if (key === "OS") return "Meta";
  return key;
}

const b = (key: string, m: Partial<Binding> = {}): Binding => ({ key, ctrl: false, alt: false, shift: false, meta: false, ...m });

export const DEFAULT_BINDINGS: KeyBindings = {
  undo: [b("z", { ctrl: true })],
  redo: [b("y", { ctrl: true }), b("z", { ctrl: true, shift: true })],
  advance: [b(" ")],
  newLine: [b("Enter")],
  toggleMode: [b("m")],
  focus: [b("f")],
  prevSheet: [b("PageUp")],
  nextSheet: [b("PageDown")],
  showTools: [b("t")],
  eraser: [b("x")],
  lasso: [b("l")],
  applyPen: [b("r")],
  copy: [b("c", { ctrl: true })],
  cut: [b("x", { ctrl: true })],
  paste: [b("v", { ctrl: true })],
  duplicate: [b("d", { ctrl: true })],
  sizeUp: [b("]")],
  sizeDown: [b("[")],
  size1: [b("1", { alt: true })],
  size2: [b("2", { alt: true })],
  size3: [b("3", { alt: true })],
  size4: [b("4", { alt: true })],
  size5: [b("5", { alt: true })],
  slot1: [b("1")],
  slot2: [b("2")],
  slot3: [b("3")],
  slot4: [b("4")],
  slot5: [b("5")],
  slot6: [b("6")],
  slot7: [b("7")],
  slot8: [b("8")],
  slot9: [b("9")],
  penLab: [b("p")],
  settings: [b(",", { ctrl: true })],
  library: [b("o")],
  // Unbound to start with; set one in Settings › Keys.
  calculator: [],
  zoomIn: [b("q"), b("+")],
  zoomOut: [b("e"), b("-")],
  moveLeft: [b("a"), b("ArrowLeft")],
  moveRight: [b("d"), b("ArrowRight")],
  moveUp: [b("w"), b("ArrowUp")],
  moveDown: [b("s"), b("ArrowDown")],
  deleteSelection: [b("Delete"), b("Backspace")],
  pan: [b("Alt")],
};

/** A single non-letter character (e.g. "+") already carries Shift, so Shift is not part of its binding. */
function shiftIsPartOfChar(key: string): boolean {
  return key.length === 1 && key.toLowerCase() === key.toUpperCase();
}

function isModifier(key: string): boolean {
  return MODIFIER_KEYS.has(key);
}

export function bindingFromKey(k: KeyInput): Binding {
  const key = normKey(k.key);
  return {
    key,
    ctrl: k.ctrlKey && key !== "Control",
    alt: k.altKey && key !== "Alt",
    shift: k.shiftKey && key !== "Shift" && !shiftIsPartOfChar(key),
    meta: k.metaKey && key !== "Meta",
  };
}

export function matches(bind: Binding, k: KeyInput): boolean {
  const key = normKey(k.key);
  if (key !== bind.key) return false;
  if (k.ctrlKey !== bind.ctrl && key !== "Control") return false;
  if (k.altKey !== bind.alt && key !== "Alt") return false;
  if (k.metaKey !== bind.meta && key !== "Meta") return false;
  if (k.shiftKey !== bind.shift) {
    if (!shiftIsPartOfChar(key) && key !== "Shift") return false;
  }
  return true;
}

export function sameBinding(x: Binding, y: Binding): boolean {
  return x.key === y.key && x.ctrl === y.ctrl && x.alt === y.alt && x.shift === y.shift && x.meta === y.meta;
}

const KEY_NAMES: Record<string, string> = {
  " ": "Space",
  ArrowLeft: "←",
  ArrowRight: "→",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Control: "Ctrl",
};

export function formatBinding(bind: Binding): string {
  const parts: string[] = [];
  if (bind.ctrl) parts.push("Ctrl");
  if (bind.alt) parts.push("Alt");
  if (bind.shift) parts.push("Shift");
  if (bind.meta) parts.push("Meta");
  parts.push(KEY_NAMES[bind.key] ?? (bind.key.length === 1 ? bind.key.toUpperCase() : bind.key));
  return parts.join("+");
}

export function parseBinding(v: unknown): Binding | null {
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.key !== "string" || o.key === "") return null;
  if (typeof o.ctrl !== "boolean" || typeof o.alt !== "boolean" || typeof o.shift !== "boolean" || typeof o.meta !== "boolean") return null;
  const key = normKey(o.key);
  return { key, ctrl: o.ctrl, alt: o.alt, shift: o.shift && !shiftIsPartOfChar(key), meta: o.meta };
}

export function findConflict(map: KeyBindings, bind: Binding, except?: ActionId): ActionId | null {
  for (const id of ACTION_IDS) {
    if (id === except) continue;
    if (map[id].some((x) => sameBinding(x, bind))) return id;
  }
  return null;
}

export type CaptureState =
  | { status: "waiting"; pending: Binding | null }
  | { status: "done"; binding: Binding }
  | { status: "cancelled" };

export const CAPTURE_START: CaptureState = { status: "waiting", pending: null };

/** Feeds key events into a rebinding capture. A lone modifier is only taken when it is released. */
export function captureStep(s: CaptureState, ev: KeyInput & { type: "down" | "up" }): CaptureState {
  if (s.status !== "waiting") return s;
  if (ev.type === "down") {
    if (ev.key === "Escape") return { status: "cancelled" };
    const binding = bindingFromKey(ev);
    return isModifier(binding.key) ? { status: "waiting", pending: binding } : { status: "done", binding };
  }
  if (s.pending && normKey(ev.key) === s.pending.key) return { status: "done", binding: s.pending };
  return s;
}

const MODIFIER_FLAG = { Control: "ctrlKey", Alt: "altKey", Shift: "shiftKey", Meta: "metaKey" } as const;

/** Held state of a modifier-only binding as seen on a pointer event; null when it cannot be known. */
export function heldFromPointer(
  bind: Binding,
  e: { altKey: boolean; ctrlKey: boolean; shiftKey: boolean; metaKey: boolean },
): boolean | null {
  const flag = MODIFIER_FLAG[bind.key as keyof typeof MODIFIER_FLAG];
  return flag ? e[flag] : null;
}
