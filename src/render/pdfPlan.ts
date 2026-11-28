// What to render of a PDF page, and how much to keep. Pure (no DOM), so it is tested in node.
// A page is rendered at the screen's scale rounded up to a step, so one render serves a range
// of zooms and is never softer than the screen. When the whole page at that scale would be
// too many pixels (zoomed far in, or the magnified writing strip), only the tiles in view are.

/** A tile's side in device pixels. */
export const TILE_PX = 1024;

/** Device pixels per page unit, rounded up to the next step of √2. */
export function scaleStep(k: number): number {
  const c = Math.min(32, Math.max(1 / 32, k));
  return 2 ** (Math.ceil(Math.log2(c) * 2 - 1e-9) / 2);
}

export interface Tile {
  col: number;
  row: number;
  /** In page units, from the PDF page's top-left. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RenderPlan = { kind: "full"; w: number; h: number } | { kind: "tiles"; size: number; tiles: Tile[] };

/**
 * The whole page (size in device pixels) when it fits `maxPx`, otherwise the tiles that
 * meet `visible`. `rect` is the page's size and `visible` the part in view, both in page
 * units from the page's top-left; `k` is the step (device pixels per page unit).
 */
export function renderPlan(rect: { w: number; h: number }, k: number, visible: { x0: number; y0: number; x1: number; y1: number }, maxPx: number): RenderPlan {
  const w = Math.ceil(rect.w * k), h = Math.ceil(rect.h * k);
  if (w * h <= maxPx) return { kind: "full", w, h };
  const size = TILE_PX / k;
  const x0 = Math.max(0, visible.x0), y0 = Math.max(0, visible.y0);
  const x1 = Math.min(rect.w, visible.x1), y1 = Math.min(rect.h, visible.y1);
  const tiles: Tile[] = [];
  if (x1 > x0 && y1 > y0) {
    for (let row = Math.floor(y0 / size); row * size < y1; row++) {
      for (let col = Math.floor(x0 / size); col * size < x1; col++) {
        const x = col * size, y = row * size;
        tiles.push({ col, row, x, y, w: Math.min(size, rect.w - x), h: Math.min(size, rect.h - y) });
      }
    }
  }
  return { kind: "tiles", size, tiles };
}

/** Least-recently-used cache with a cost budget; `dispose` runs on what it drops. */
export class Lru<K, V> {
  #map = new Map<K, V>();
  #size = 0;

  constructor(
    private readonly budget: number,
    private readonly cost: (v: V) => number,
    private readonly dispose: (v: V) => void,
  ) {}

  get size(): number {
    return this.#size;
  }

  get(k: K): V | undefined {
    const v = this.#map.get(k);
    if (v === undefined) return undefined;
    this.#map.delete(k);
    this.#map.set(k, v);
    return v;
  }

  /** Without touching its place in the order. */
  peek(k: K): V | undefined {
    return this.#map.get(k);
  }

  keys(): IterableIterator<K> {
    return this.#map.keys();
  }

  set(k: K, v: V): void {
    const old = this.#map.get(k);
    if (old !== undefined) {
      this.#map.delete(k);
      this.#size -= this.cost(old);
      if (old !== v) this.dispose(old);
    }
    this.#map.set(k, v);
    this.#size += this.cost(v);
    for (const [key, val] of this.#map) {
      if (this.#size <= this.budget || key === k) break;
      this.#map.delete(key);
      this.#size -= this.cost(val);
      this.dispose(val);
    }
  }
}
