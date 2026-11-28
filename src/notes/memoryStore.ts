// In-memory notes folder for tests, with switches to simulate failures and crashes.
import { StoreError, type Entry, type NotesStore } from "./store";

export class MemoryStore implements NotesStore {
  readonly files = new Map<string, { text: string; mtime: number; bytes?: Uint8Array }>();
  /** Every write fails with "disk is full" while set. */
  failWrites = false;
  /** Every move fails (like a file held open by another program) while set. */
  failMoves = false;
  #clock = 1;
  #crashIn: number | null = null;

  /** The next `n` mutating calls succeed; every one after that throws, like a crash. */
  crashAfter(n: number): void {
    this.#crashIn = n;
  }

  /** Lets calls succeed again (the "app restarted"). */
  recover(): void {
    this.#crashIn = null;
  }

  #mutate(): void {
    if (this.#crashIn === null) return;
    if (this.#crashIn <= 0) throw new StoreError("other", "simulated crash");
    this.#crashIn--;
  }

  async read(path: string): Promise<string | null> {
    return this.files.get(path)?.text ?? null;
  }

  async write(path: string, text: string): Promise<void> {
    if (this.failWrites) throw new StoreError("full", "full: simulated");
    this.#mutate();
    this.files.set(path, { text, mtime: this.#clock++ });
  }

  async readBytes(path: string): Promise<Uint8Array | null> {
    const b = this.files.get(path)?.bytes;
    return b ? new Uint8Array(b) : null;
  }

  async writeBytes(path: string, data: Uint8Array): Promise<void> {
    if (this.failWrites) throw new StoreError("full", "full: simulated");
    this.#mutate();
    this.files.set(path, { text: "", bytes: new Uint8Array(data), mtime: this.#clock++ });
  }

  async list(dir: string): Promise<Entry[]> {
    const prefix = dir ? `${dir}/` : "";
    const out = new Map<string, Entry>();
    for (const [path, f] of this.files) {
      if (!path.startsWith(prefix)) continue;
      const rest = path.slice(prefix.length);
      const slash = rest.indexOf("/");
      const name = slash < 0 ? rest : rest.slice(0, slash);
      const prev = out.get(name);
      out.set(name, { name, dir: slash >= 0, mtime: Math.max(prev?.mtime ?? 0, f.mtime) });
    }
    return [...out.values()];
  }

  async move(from: string, to: string): Promise<void> {
    if (this.failMoves) throw new StoreError("denied", "denied: simulated sharing violation");
    const moving = [...this.files.keys()].filter((p) => p === from || p.startsWith(`${from}/`));
    if (!moving.length) throw new StoreError("missing", `missing: ${from}`);
    if ([...this.files.keys()].some((p) => p === to || p.startsWith(`${to}/`))) {
      throw new StoreError("other", `other: ${to} already exists`);
    }
    this.#mutate();
    for (const p of moving) {
      const f = this.files.get(p)!;
      this.files.delete(p);
      this.files.set(to + p.slice(from.length), f);
    }
  }
}
