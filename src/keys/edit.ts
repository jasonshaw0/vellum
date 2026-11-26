import type { ActionId } from "./actions";
import { MAX_BINDINGS } from "./actions";
import { DEFAULT_BINDINGS, findConflict, sameBinding, type Binding, type KeyBindings } from "./binding";

/**
 * Adds a binding to an action, taking it from whichever other action had it.
 * Does nothing when the action already has it or has no room (nothing is taken away then).
 */
export function addBinding(keys: KeyBindings, action: ActionId, bind: Binding): void {
  if (keys[action].some((x) => sameBinding(x, bind))) return;
  if (keys[action].length >= MAX_BINDINGS) return;
  const other = findConflict(keys, bind, action);
  if (other) keys[other] = keys[other].filter((x) => !sameBinding(x, bind));
  keys[action].push({ ...bind });
}

export function removeBinding(keys: KeyBindings, action: ActionId, index: number): void {
  keys[action] = keys[action].filter((_, i) => i !== index);
}

/**
 * Puts `bind` on an action, in place of the chip at `index` (or as a new chip when null).
 * When the action already has it on any chip, nothing changes: dropping the old chip
 * first would lose it, as adding the duplicate does nothing.
 */
export function rebind(keys: KeyBindings, action: ActionId, index: number | null, bind: Binding): void {
  if (keys[action].some((x) => sameBinding(x, bind))) return;
  if (index !== null) removeBinding(keys, action, index);
  addBinding(keys, action, bind);
}

export function resetAction(keys: KeyBindings, action: ActionId): void {
  keys[action] = DEFAULT_BINDINGS[action].map((x) => ({ ...x }));
}
