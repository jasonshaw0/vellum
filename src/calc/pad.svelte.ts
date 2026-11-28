// The calculator pad's state: its ink (with undo), what each row was read as, and the
// results. Solve reads only rows whose ink changed since they were last read (Gemini),
// then works out every row in order (SymPy), so editing one line re-reads just that line.
import { eraserHits } from "../doc/hit";
import type { Stroke } from "../doc/types";
import type { RawSample } from "../engine/types";
import { BUILTINS } from "../pens/builtins";
import type { PenPreset } from "../pens/types";
import { prepareStroke, StrokeCache, type PreparedStroke } from "../render/prepared";
import { solveLines, type LineResult } from "./engine";
import { readError, readRows, type MathLine } from "./read";
import { groupRows, rowKey, unionBox } from "./rows";

export type PadTool = "pen" | "eraser";

export interface RowResult {
  row: number;
  /** The row's ink when it was solved: the result is shown only while it still matches. */
  key: string;
  line: MathLine;
  result: LineResult;
}

/** The pen the pad writes with: the fineliner, in an ink that shows on the panel. */
function padPen(ink: string): PenPreset {
  const fine = BUILTINS.find((b) => b.id === "builtin:fineliner")!;
  return { ...structuredClone(fine), ink: ink as PenPreset["ink"], size: 2.6 };
}

export class CalcPad {
  strokes: Stroke[] = $state.raw([]);
  live: PreparedStroke | null = $state.raw(null);
  tool: PadTool = $state("pen");
  status: "idle" | "reading" | "solving" = $state("idle");
  /** A problem with the whole solve (no key, no network...). */
  error: string | null = $state(null);
  results: RowResult[] = $state.raw([]);
  erasing: Set<string> = $state.raw(new Set());

  #undo: Stroke[][] = [];
  #redo: Stroke[][] = [];
  #current: RawSample[] | null = null;
  #eraserPath: RawSample[] = [];
  #cache = new StrokeCache();
  /** What each row's ink was read as, by row key. */
  #read = new Map<string, MathLine>();
  ink = "carbon";

  get prepared(): PreparedStroke[] {
    return this.strokes.map((s) => this.#cache.get(s));
  }

  #set(next: Stroke[]): void {
    this.#undo.push(this.strokes);
    if (this.#undo.length > 200) this.#undo.shift();
    this.#redo = [];
    this.strokes = next;
  }
  undo(): void {
    const prev = this.#undo.pop();
    if (!prev) return;
    this.#redo.push(this.strokes);
    this.strokes = prev;
  }
  redo(): void {
    const next = this.#redo.pop();
    if (!next) return;
    this.#undo.push(this.strokes);
    this.strokes = next;
  }
  clear(): void {
    if (!this.strokes.length) return;
    this.#set([]);
    this.results = [];
    this.error = null;
  }

  // ---------- writing ----------
  start(s: RawSample): void {
    if (this.tool === "eraser") {
      this.#eraserPath = [s];
      this.erasing = new Set(eraserHits(this.prepared, this.#eraserPath, 8));
      return;
    }
    this.#current = [s];
    this.live = prepareStroke({ raw: this.#current, pen: padPen(this.ink), seed: 1 }, false);
  }
  move(samples: RawSample[]): void {
    if (this.tool === "eraser") {
      const seg = [this.#eraserPath[this.#eraserPath.length - 1]!, ...samples];
      this.#eraserPath.push(...samples);
      const hits = eraserHits(this.prepared, seg, 8).filter((id) => !this.erasing.has(id));
      if (hits.length) this.erasing = new Set([...this.erasing, ...hits]);
      return;
    }
    if (!this.#current) return;
    this.#current.push(...samples);
    this.live = prepareStroke({ raw: this.#current, pen: padPen(this.ink), seed: 1 }, false);
  }
  end(): void {
    if (this.tool === "eraser") {
      if (this.erasing.size) this.#set(this.strokes.filter((s) => !this.erasing.has(s.id)));
      this.erasing = new Set();
      this.#eraserPath = [];
      return;
    }
    const raw = this.#current;
    this.#current = null;
    this.live = null;
    if (raw?.length) this.#set([...this.strokes, { id: crypto.randomUUID(), raw, pen: padPen(this.ink), seed: this.strokes.length + 1 }]);
  }

  // ---------- solving ----------
  /** The result to show for a row, if its ink hasn't changed since it was solved. */
  resultFor(row: number, key: string): RowResult | null {
    return this.results.find((r) => r.row === row && r.key === key) ?? null;
  }

  async solve(): Promise<void> {
    if (this.status !== "idle") return;
    const rows = groupRows(this.strokes).map((r) => ({ ...r, key: rowKey(r.strokes) }));
    this.error = null;
    if (!rows.length) {
      this.results = [];
      return;
    }
    const unread = rows.filter((r) => !this.#read.has(r.key));
    try {
      if (unread.length) {
        this.status = "reading";
        const lines = await readRows(unread.map((r) => rowImage(r.strokes)));
        unread.forEach((r, i) => this.#read.set(r.key, lines[i]!));
      }
      this.status = "solving";
      const lines = rows.map((r) => this.#read.get(r.key)!);
      const out = await solveLines(lines);
      this.results = rows.map((r, i) => ({ row: r.row, key: r.key, line: lines[i]!, result: out[i] ?? {} }));
    } catch (e) {
      this.error = readError(e);
    } finally {
      this.status = "idle";
    }
  }
}

/** One row's ink as a PNG (base64, black on white, cropped and scaled for reading). */
export function rowImage(strokes: Stroke[]): string {
  const b = unionBox(strokes);
  const pad = 10;
  const w = b.maxX - b.minX + 2 * pad, h = b.maxY - b.minY + 2 * pad;
  // Enough pixels to read small writing, not so many that the request grows.
  const scale = Math.min(2, 1600 / w, 360 / h);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.setTransform(scale, 0, 0, scale, (pad - b.minX) * scale, (pad - b.minY) * scale);
  ctx.fillStyle = "#000000";
  for (const s of strokes) {
    const p = prepareStroke({ ...s, pen: { ...s.pen, ink: "#000000" } }, true);
    if (p.path) ctx.fill(p.path, "nonzero");
  }
  return c.toDataURL("image/png").split(",")[1]!;
}
