// Pictures for image strokes, loaded from the note's files and decoded once. Files are named
// by their content (notes/paths.ts assetName), so one cache serves every note: the same
// name is always the same picture. The open note sets where files are read from.
export type Decoded = ImageBitmap | HTMLImageElement;

const decodeBitmap = async (bytes: Uint8Array, mime: string): Promise<Decoded> => createImageBitmap(new Blob([bytes as BlobPart], { type: mime }));

export class AssetCache {
  #ready = new Map<string, Decoded>();
  #tried = new Set<string>();
  /** Loads under way, so a wait shares the load already started. */
  #loading = new Map<string, Promise<void>>();
  #version = 0;
  #listeners = new Set<() => void>();

  constructor(
    private load: (name: string) => Promise<Uint8Array | null>,
    private decode: (bytes: Uint8Array, mime: string) => Promise<Decoded> = decodeBitmap,
    onReady?: () => void,
  ) {
    if (onReady) this.#listeners.add(onReady);
  }

  /** Where files come from (the open note's folder). Pictures already loaded stay. */
  setLoader(load: (name: string) => Promise<Uint8Array | null>): void {
    this.load = load;
    // Names that failed may exist in the newly opened note.
    this.#tried = new Set(this.#ready.keys());
  }

  /** Called whenever a picture becomes ready; returns an unsubscribe. */
  subscribe(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  get version(): number {
    return this.#version;
  }

  /** The picture, or null while it loads (or when its file is missing). Starts loading once. */
  get(name: string, mime: string): Decoded | null {
    const hit = this.#ready.get(name);
    if (hit) return hit;
    if (!this.#tried.has(name)) this.#start(name, mime);
    return null;
  }

  /** The picture once its file is read and decoded; null when it is missing or broken. */
  async whenReady(name: string, mime: string): Promise<Decoded | null> {
    const hit = this.#ready.get(name);
    if (hit) return hit;
    await (this.#loading.get(name) ?? this.#start(name, mime));
    return this.#ready.get(name) ?? null;
  }

  #start(name: string, mime: string): Promise<void> {
    this.#tried.add(name);
    const p = this.load(name)
      .then((bytes) => (bytes ? this.#decode(name, bytes, mime) : undefined))
      .catch(() => undefined)
      .finally(() => this.#loading.delete(name));
    this.#loading.set(name, p);
    return p;
  }

  /** Bytes already in hand (just pasted): decode without reading the file. */
  put(name: string, bytes: Uint8Array, mime: string): void {
    this.#tried.add(name);
    void this.#decode(name, bytes, mime).catch(() => undefined);
  }

  async #decode(name: string, bytes: Uint8Array, mime: string): Promise<void> {
    const img = await this.decode(bytes, mime);
    this.#ready.set(name, img);
    this.#version++;
    for (const fn of this.#listeners) fn();
  }
}

/** The app's picture cache. */
export const assets = new AssetCache(async () => null);
