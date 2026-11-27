// Everything that floats above the notebook (sheets, dialogs, popovers, menus, key capture)
// registers here. Esc closes the top entry; while any entry is open the pen does not write.
// One handler in App replaces the per-component Esc listeners.

export interface OverlayEntry {
  id: number;
  /** Called by Esc or an outside click; the owner removes itself by closing. */
  close: () => void;
  /** Modal entries block the notebook; non-modal ones (a hover menu) only take Esc. */
  modal: boolean;
}

let next = 1;

class OverlayStack {
  entries: OverlayEntry[] = $state([]);

  /** Registers an overlay; returns a function that removes it again. */
  push(close: () => void, opts: { modal?: boolean } = {}): () => void {
    const entry: OverlayEntry = { id: next++, close, modal: opts.modal ?? true };
    this.entries = [...this.entries, entry];
    return () => {
      this.entries = this.entries.filter((e) => e.id !== entry.id);
    };
  }

  get blocking(): boolean {
    return this.entries.some((e) => e.modal);
  }

  get open(): boolean {
    return this.entries.length > 0;
  }

  /** Esc: closes the top entry. False when nothing was open. */
  closeTop(): boolean {
    const top = this.entries.at(-1);
    if (!top) return false;
    top.close();
    return true;
  }

  isTop(id: number): boolean {
    return this.entries.at(-1)?.id === id;
  }
}

export const overlays = new OverlayStack();

/** Keeps Tab inside `root` (sheets and dialogs). */
export function trapFocus(root: HTMLElement, e: KeyboardEvent) {
  if (e.key !== "Tab") return;
  const items = [...root.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (el) => el.offsetParent !== null,
  );
  if (items.length === 0) return;
  const first = items[0]!, last = items.at(-1)!;
  if (e.shiftKey && document.activeElement === first) {
    last.focus();
    e.preventDefault();
  } else if (!e.shiftKey && document.activeElement === last) {
    first.focus();
    e.preventDefault();
  }
}
