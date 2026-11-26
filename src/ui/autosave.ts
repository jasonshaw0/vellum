// Debounced saving with an awaitable flush and retry on failure. One write at a time.
export interface Autosaver {
  /** A change happened; save after the delay. */
  schedule(): void;
  /** Saves now if a change is pending (after any write in flight); true when nothing is left unsaved. */
  flush(): Promise<boolean>;
  /** Stops timers; later changes are not saved. */
  dispose(): void;
}

const RETRY_MS = 2000;

/** `write` resolves false (or throws) when the save failed; `onStatus` hears about every change of saved/failed. */
export function createAutosaver(write: () => Promise<boolean>, delayMs: number, onStatus?: (saved: boolean) => void): Autosaver {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  let disposed = false;
  let running: Promise<void> | null = null;
  let lastStatus: boolean | null = null;

  const arm = (ms: number) => {
    clearTimeout(timer);
    if (!disposed) timer = setTimeout(() => void run(), ms);
  };

  async function run(): Promise<boolean> {
    clearTimeout(timer);
    timer = undefined;
    while (running) await running;
    if (!pending) return true;
    // Cleared before writing: a change made during the write marks it pending again.
    pending = false;
    let ok = false;
    running = (async () => {
      try {
        ok = await write();
      } catch {
        ok = false;
      }
    })();
    await running;
    running = null;
    if (ok !== lastStatus) {
      lastStatus = ok;
      onStatus?.(ok);
    }
    if (!ok) {
      pending = true;
      arm(RETRY_MS);
    }
    return ok;
  }

  return {
    schedule() {
      if (disposed) return;
      pending = true;
      arm(delayMs);
    },
    async flush() {
      let ok = await run();
      while (ok && pending) ok = await run();
      return ok;
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}
