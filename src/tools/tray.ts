import type { ToolSettings } from "../settings/types";

export const ERASER = "eraser";
export const LASSO = "lasso";
export type ToolId = string;

const MAX_RECENT = 8;

export function syncPinned(t: ToolSettings, allIds: ToolId[]): ToolSettings {
  const valid = new Set(allIds);
  const known = new Set(t.known);
  const pinned = [...new Set(t.pinned)].filter((id) => valid.has(id));
  for (const id of allIds) if (!known.has(id) && !pinned.includes(id)) pinned.push(id);
  return { ...t, pinned, known: [...allIds] };
}

export function pin(t: ToolSettings, id: ToolId): ToolSettings {
  return t.pinned.includes(id) ? { ...t, pinned: [...t.pinned] } : { ...t, pinned: [...t.pinned, id] };
}

export function unpin(t: ToolSettings, id: ToolId): ToolSettings {
  return { ...t, pinned: t.pinned.filter((p) => p !== id) };
}

export function movePinned(t: ToolSettings, from: number, to: number): ToolSettings {
  const pinned = [...t.pinned];
  if (from < 0 || from >= pinned.length) return { ...t, pinned };
  const item = pinned.splice(from, 1)[0] as ToolId;
  pinned.splice(Math.max(0, Math.min(to, pinned.length)), 0, item);
  return { ...t, pinned };
}

export function replacePinned(t: ToolSettings, oldId: ToolId, newId: ToolId): ToolSettings {
  return { ...t, pinned: t.pinned.map((p) => (p === oldId ? newId : p)) };
}

export function slotId(pinned: ToolId[], n: number): ToolId | null {
  return pinned[n - 1] ?? null;
}

export function marginList(pinned: ToolId[], current: ToolId): ToolId[] {
  return pinned.includes(current) ? [...pinned] : [...pinned, current];
}

export function copyName(base: string, taken: string[]): string {
  let n = 2;
  while (taken.includes(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function pushRecentColor(recent: string[], c: string): string[] {
  return [c, ...recent.filter((x) => x !== c)].slice(0, MAX_RECENT);
}
