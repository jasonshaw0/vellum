// The app draws its own window frame (tauri.conf.json: decorations off). The top bar is
// the drag area; these helpers do nothing in a plain browser (npm run dev).
import { isTauri } from "@tauri-apps/api/core";

async function win() {
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  return getCurrentWindow();
}

export const framed = (): boolean => isTauri();

export async function minimize(): Promise<void> {
  if (isTauri()) await (await win()).minimize();
}

export async function toggleMaximize(): Promise<void> {
  if (isTauri()) await (await win()).toggleMaximize();
}

/** Asks to close: the app's close handler still saves first (onCloseRequested). */
export async function closeWindow(): Promise<void> {
  if (isTauri()) await (await win()).close();
  else window.close();
}

export async function isMaximized(): Promise<boolean> {
  return isTauri() ? (await win()).isMaximized() : false;
}

/** Calls `fn` whenever the window is resized (to track maximised state). */
export async function onResized(fn: () => void): Promise<() => void> {
  if (!isTauri()) return () => {};
  return (await win()).onResized(fn);
}

/**
 * Drag the window from a press on the bar's empty space; double-click maximises.
 * Presses on buttons, links and fields are left alone.
 */
export function dragFromBar(e: PointerEvent): void {
  if (!isTauri() || e.button !== 0) return;
  const t = e.target as Element | null;
  if (t?.closest("button, a, input, select, textarea, [role=button], [data-no-drag]")) return;
  if (e.detail === 2) {
    void toggleMaximize();
    return;
  }
  void win().then((w) => w.startDragging());
}
