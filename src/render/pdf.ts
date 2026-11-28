// PDF pages on their sheets, drawn with pdf.js (bundled with its worker and support files,
// so it works offline). Pages are rendered at the screen's scale rounded to a step and kept
// in a small cache; far zooms render only the tiles in view (pdfPlan.ts). While a sharper
// render is on its way the best one held is stretched into place. Files are named by their
// content (notes/paths.ts), so one cache serves every note; the open note sets the loader.
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { PdfPageSize } from "../doc/pdfImport";
import type { SheetBounds } from "../doc/sheets";
import { Lru, renderPlan, scaleStep, type Tile } from "./pdfPlan";

/** Pixels the cache holds across all pages (about 128 MB). */
const CACHE_PX = 32e6;
/** A whole page renders at once up to this many pixels; beyond, in tiles. */
const FULL_MAX_PX = 8e6;
/** Renders at a time. */
const CONCURRENCY = 2;
/** Open PDF documents kept. */
const MAX_DOCS = 4;

type PdfJs = typeof import("pdfjs-dist");
let lib: Promise<PdfJs> | null = null;
function pdfjs(): Promise<PdfJs> {
  lib ??= Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]).then(([m, worker]) => {
    m.GlobalWorkerOptions.workerSrc = worker.default;
    return m;
  });
  return lib;
}

/** Fonts, character maps, colour profiles and decoders pdf.js asks for (copied to public/pdfjs/ by scripts/pdfjs.mjs). */
const support = (dir: string) => new URL(`pdfjs/${dir}/`, document.baseURI).href;

async function openDocument(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const m = await pdfjs();
  // pdf.js takes the buffer over (it moves to the worker): give it a copy.
  return m.getDocument({
    data: bytes.slice(),
    cMapUrl: support("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: support("standard_fonts"),
    wasmUrl: support("wasm"),
    iccUrl: support("iccs"),
    enableXfa: false,
  }).promise;
}

/** Why a file can't be imported, in a few words. */
export function pdfError(e: unknown): string {
  const name = e instanceof Error ? e.name : "";
  if (name === "PasswordException") return "it is protected by a password";
  if (name === "InvalidPDFException") return "it isn't a PDF, or it is damaged";
  return "it couldn't be read";
}

interface Rendered {
  canvas: HTMLCanvasElement;
  step: number;
}

interface Job {
  key: string;
  base: string;
  asset: string;
  page: number;
  step: number;
  rect: { w: number; h: number };
  tile: Tile | null;
  viewers: Set<string>;
  running?: boolean;
}

type PageListener = (asset: string, page: number) => void;

export class PdfPages {
  #load: (name: string) => Promise<Uint8Array | null> = async () => null;
  #docs = new Map<string, Promise<PDFDocumentProxy | null>>();
  #renders = new Lru<string, Rendered>(CACHE_PX, (r) => r.canvas.width * r.canvas.height, (r) => {
    // Frees the pixels now rather than whenever the canvas is collected.
    r.canvas.width = r.canvas.height = 0;
  });
  #queue: Job[] = [];
  #pending = new Map<string, Job>();
  #running = 0;
  /** The step each view last asked for, per page: an older request from that view is stale. */
  #viewerStep = new Map<string, number>();
  #listeners = new Set<PageListener>();

  /** Where files come from (the open note's folder). */
  setLoader(load: (name: string) => Promise<Uint8Array | null>): void {
    this.#load = load;
    // A file that was missing may be in the newly opened note.
    for (const [k, p] of this.#docs) void p.then((d) => d === null && this.#docs.get(k) === p && this.#docs.delete(k));
  }

  /** Called when a render of a page arrives; returns an unsubscribe. */
  subscribe(fn: PageListener): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  /**
   * Draws the PDF page of `sheet` (if it has one) into its rect. The context is in page
   * units; `k` is device pixels per page unit, `visible` the part in view. `viewer` names
   * the view asking, so a request it has zoomed past is dropped.
   */
  paint(ctx: CanvasRenderingContext2D, sheet: SheetBounds, visible: { minX: number; minY: number; maxX: number; maxY: number }, k: number, viewer: string, placeholder: string): void {
    const pdf = sheet.pdf;
    if (!pdf) return;
    const r = pdf.rect;
    const ox = r.x, oy = sheet.top + r.y;
    const vis = { x0: visible.minX - ox, y0: visible.minY - oy, x1: visible.maxX - ox, y1: visible.maxY - oy };
    if (vis.x1 <= 0 || vis.y1 <= 0 || vis.x0 >= r.w || vis.y0 >= r.h) return;
    const step = scaleStep(k);
    const base = `${pdf.asset}|${pdf.page}`;
    this.#viewerStep.set(`${viewer}|${base}`, step);
    const plan = renderPlan(r, step, vis, FULL_MAX_PX);

    const fallback = this.#bestFull(base);
    if (fallback) ctx.drawImage(fallback.canvas, ox, oy, r.w, r.h);
    else {
      ctx.fillStyle = placeholder;
      ctx.fillRect(ox, oy, r.w, r.h);
    }
    const job = { base, asset: pdf.asset, page: pdf.page, step, rect: { w: r.w, h: r.h } };
    if (plan.kind === "full") {
      const key = `${base}|${step}|full`;
      const got = this.#renders.get(key);
      if (got) {
        if (got !== fallback) ctx.drawImage(got.canvas, ox, oy, r.w, r.h);
      } else this.#want({ ...job, key, tile: null }, viewer);
      return;
    }
    for (const t of plan.tiles) {
      const key = `${base}|${step}|${t.col},${t.row}`;
      const got = this.#renders.get(key);
      if (got) ctx.drawImage(got.canvas, ox + t.x, oy + t.y, got.canvas.width / step, got.canvas.height / step);
      else this.#want({ ...job, key, tile: t }, viewer);
    }
  }

  /** Page sizes (points, as each page is turned) of a PDF's bytes; keeps it open under `asset`. Throws when it isn't a readable PDF. */
  async pageSizes(bytes: Uint8Array, asset: string): Promise<PdfPageSize[]> {
    const doc = await openDocument(bytes);
    const out: PdfPageSize[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
      out.push({ w: vp.width, h: vp.height });
    }
    this.#keepDoc(asset, Promise.resolve(doc));
    return out;
  }

  /** One page, `widthPx` wide, for export (not cached); null when its file is missing or unreadable. */
  async renderPage(asset: string, page: number, widthPx: number): Promise<HTMLCanvasElement | null> {
    const doc = await this.#doc(asset);
    if (!doc) return null;
    const p = await doc.getPage(page + 1);
    const vp = p.getViewport({ scale: widthPx / p.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(vp.width));
    canvas.height = Math.max(1, Math.ceil(vp.height));
    await p.render({ canvas, viewport: vp, intent: "print" }).promise;
    return canvas;
  }

  #bestFull(base: string): Rendered | undefined {
    let best: Rendered | undefined;
    for (const key of this.#renders.keys()) {
      if (!key.startsWith(`${base}|`) || !key.endsWith("|full")) continue;
      const r = this.#renders.peek(key)!;
      if (!best || r.step > best.step) best = r;
    }
    return best;
  }

  #want(j: Omit<Job, "viewers" | "running">, viewer: string): void {
    const queued = this.#pending.get(j.key);
    if (queued) {
      queued.viewers.add(viewer);
      // Asked again: to the front of the line.
      if (!queued.running) this.#queue = [...this.#queue.filter((x) => x !== queued), queued];
    } else {
      const job: Job = { ...j, viewers: new Set([viewer]) };
      this.#pending.set(j.key, job);
      this.#queue.push(job);
    }
    this.#pump();
  }

  /** Still wanted: some view that asked for it still shows the page at this step. */
  #wanted(j: Job): boolean {
    for (const v of j.viewers) if (this.#viewerStep.get(`${v}|${j.base}`) === j.step) return true;
    return false;
  }

  #pump(): void {
    while (this.#running < CONCURRENCY && this.#queue.length) {
      // Newest first: what is on screen now matters more than what was a moment ago.
      const job = this.#queue.pop()!;
      if (!this.#wanted(job)) {
        this.#pending.delete(job.key);
        continue;
      }
      job.running = true;
      this.#running++;
      void this.#render(job)
        .then((canvas) => {
          if (!canvas) return;
          this.#renders.set(job.key, { canvas, step: job.step });
          for (const fn of this.#listeners) fn(job.asset, job.page);
        })
        .catch(() => undefined)
        .finally(() => {
          this.#running--;
          this.#pending.delete(job.key);
          this.#pump();
        });
    }
  }

  async #render(j: Job): Promise<HTMLCanvasElement | null> {
    const doc = await this.#doc(j.asset);
    if (!doc || j.page >= doc.numPages) return null;
    const page = await doc.getPage(j.page + 1);
    const vp = page.getViewport({ scale: (j.step * j.rect.w) / page.getViewport({ scale: 1 }).width });
    const canvas = document.createElement("canvas");
    if (!j.tile) {
      canvas.width = Math.max(1, Math.ceil(vp.width));
      canvas.height = Math.max(1, Math.ceil(vp.height));
      await page.render({ canvas, viewport: vp }).promise;
    } else {
      const t = j.tile;
      canvas.width = Math.max(1, Math.ceil(t.w * j.step));
      canvas.height = Math.max(1, Math.ceil(t.h * j.step));
      await page.render({ canvas, viewport: vp, transform: [1, 0, 0, 1, -t.x * j.step, -t.y * j.step] }).promise;
    }
    return canvas;
  }

  #doc(asset: string): Promise<PDFDocumentProxy | null> {
    const held = this.#docs.get(asset);
    if (held) {
      // Recently used: last to be closed.
      this.#docs.delete(asset);
      this.#docs.set(asset, held);
      return held;
    }
    const p = this.#load(asset)
      .then((bytes) => (bytes ? openDocument(bytes) : null))
      .catch(() => null);
    this.#keepDoc(asset, p);
    return p;
  }

  #keepDoc(asset: string, p: Promise<PDFDocumentProxy | null>): void {
    const old = this.#docs.get(asset);
    this.#docs.delete(asset);
    this.#docs.set(asset, p);
    if (old && old !== p) void old.then((d) => d?.loadingTask.destroy());
    while (this.#docs.size > MAX_DOCS) {
      const [k, oldest] = this.#docs.entries().next().value!;
      this.#docs.delete(k);
      void oldest.then((d) => d?.loadingTask.destroy());
    }
  }
}

/** The app's PDF pages. */
export const pdfPages = new PdfPages();
