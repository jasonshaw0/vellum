// Debounced saving with immediate flush (window closing) and retry on failure.
export interface Autosaver {
  /** A change happened; save after the delay. */
  schedule(): void;
  /** Save now if a change is pending. */
  flush(): void;
  dispose(): void;
}

const RETRY_MS = 2000;

/** `write` returns false when the save failed; `onStatus` hears about every change of saved/failed. */
export function createAutosaver(write: () => boolean, delayMs: number, onStatus?: (saved: boolean) => void): Autosaver {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let lastStatus: boolean | null = null;

  const run = () => {
    timer = undefined;
    if (!pending) return;
    const ok = write();
    if (ok !== lastStatus) {
      lastStatus = ok;
      onStatus?.(ok);
    }
    if (ok) pending = false;
    else timer = setTimeout(run, RETRY_MS);
  };

  return {
    schedule() {
      pending = true;
      clearTimeout(timer);
      timer = setTimeout(run, delayMs);
    },
    flush() {
      clearTimeout(timer);
      run();
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}
