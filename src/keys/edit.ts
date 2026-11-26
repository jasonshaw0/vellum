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

export function resetAction(keys: KeyBindings, action: ActionId): void {
  keys[action] = DEFAULT_BINDINGS[action].map((x) => ({ ...x }));
}
