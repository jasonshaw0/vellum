import type { PresetStore } from "../pens/store";
import type { ToolSettings } from "../settings/types";
import { ERASER, copyName, pin, replacePinned, type ToolId } from "./tray";

export interface QuickChange {
  color?: string;
  size: number;
}

export interface QuickEditResult {
  /** The tool actually edited: a built-in's first edit makes a copy. */
  id: ToolId;
  tools: ToolSettings;
  /** The active pen afterwards; it follows the copy when the built-in was active. */
  activeId: string;
}

/**
 * Quick colour/size edit of any tool. Built-ins are read-only: the first edit makes
 * "<Name> 2" (next free number) in the built-in's slot and unpins the built-in.
 * Writes pens through `store`; returns new tool settings without changing `tools`.
 */
export function quickEdit(store: PresetStore, tools: ToolSettings, activeId: string, id: ToolId, c: QuickChange): QuickEditResult {
  if (id === ERASER) return { id, activeId, tools: { ...tools, eraserRadius: c.size } };
  let pen = store.get(id);
  if (!pen) return { id, activeId, tools };
  if (pen.builtin) {
    const copy = store.duplicate(pen.id, copyName(pen.name, store.list().map((p) => p.name)));
    // A built-in that was not pinned has no slot: its copy is pinned at the end, like any new pen.
    tools = tools.pinned.includes(pen.id) ? replacePinned(tools, pen.id, copy.id) : pin(tools, copy.id);
    if (activeId === pen.id) activeId = copy.id;
    pen = copy;
  }
  store.update({ ...pen, color: (c.color ?? pen.color).toLowerCase(), size: c.size });
  return { id: pen.id, activeId, tools };
}
