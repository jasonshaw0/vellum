import { ACTION_IDS, type ActionId } from "../keys/actions";
import { matches, type KeyBindings } from "../keys/binding";

// Keyboard (and tablet-button) shortcuts -> notebook actions. Every action is a
// single press: the tablet buttons do not send separate key-down/up events.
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
  /** The target is inside an open popover (quick edit): its slider and colour picker keep their own arrow keys. */
  inPopover?: boolean;
}

const NON_TEXT_INPUTS = new Set(["range", "checkbox", "radio", "color", "button", "submit", "reset"]);
/** Box actions a popover's controls take for themselves (arrows step a slider). */
const BOX_ACTIONS = new Set<ActionId>(["moveLeft", "moveRight", "moveUp", "moveDown", "zoomIn", "zoomOut"]);

function typingInField(k: KeyInput): boolean {
  const tag = k.targetTag?.toUpperCase();
  if (tag === "SELECT" || tag === "TEXTAREA") return true;
  return tag === "INPUT" && !NON_TEXT_INPUTS.has((k.targetType ?? "text").toLowerCase());
}

/** Keys that must never reach the page even when they do nothing here (they would click a focused button). */
export function mustPrevent(a: ActionId | "escape"): boolean {
  return a === "newLine" || a === "advance";
}

/** Escape is fixed; everything else is the first action (in ACTION_IDS order) with a matching binding. */
export function resolveKey(map: KeyBindings, k: KeyInput): ActionId | "escape" | null {
  if (typingInField(k)) return null;
  if (k.key === "Escape") return "escape";
  for (const id of ACTION_IDS) {
    if (!map[id].some((b) => matches(b, k))) continue;
    return k.inPopover && BOX_ACTIONS.has(id) ? null : id;
  }
  return null;
}
