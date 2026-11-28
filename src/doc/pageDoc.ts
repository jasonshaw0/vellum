// A page with an undo/redo history. Strokes are never mutated: changes
// replace Stroke objects, so render caches keyed on object identity stay valid.
import type { PenPreset } from "../pens/types";
import { shapePen, shapeRaw, translateShape } from "./shapes";
import { sheetCount, trimSheets, type PaperSize, type SheetLayout, type SheetSpec } from "./sheets";
import type { Page, Stroke } from "./types";

type Command =
  | { kind: "add"; stroke: Stroke }
  /** Several strokes added together (a paste, a duplicate). */
  | { kind: "insert"; strokes: Stroke[] }
  | { kind: "remove"; items: { stroke: Stroke; index: number }[] }
  | { kind: "move"; ids: string[]; dx: number; dy: number }
  | { kind: "restyle"; items: { before: Stroke; after: Stroke }[] }
  /** Strokes cut into pieces (the pixel eraser); `index` is where `before` stood. */
  | { kind: "replace"; items: { before: Stroke; after: Stroke[]; index: number }[] };

const HISTORY_LIMIT = 500;

export class PageDoc {
  readonly id: string;
  readonly size: PaperSize;
  /** Where each sheet sits; the PDF pages of an imported note come first. */
  readonly layout: SheetLayout;
  #strokes: Stroke[];
  /** Sheets the note has (never fewer than the ink needs). Not part of undo. */
  #sheets: number;
  #undo: Command[] = [];
  #redo: Command[] = [];
  #version = 0;

  constructor(page: Page) {
    this.id = page.id;
    this.size = page.size;
    this.layout = page.sheetSpecs?.length ? { size: page.size, specs: page.sheetSpecs } : { size: page.size };
    this.#strokes = [...page.strokes];
    this.#sheets = trimSheets(this.layout, page.sheets, page.strokes);
  }

  /** Sheets in the note: the declared count or more, if ink reaches further. */
  get sheets(): number {
    return sheetCount(this.layout, this.#sheets, this.#strokes);
  }

  /** Grows the note to at least `n` sheets (a new sheet is added when writing reaches it). */
  ensureSheets(n: number): boolean {
    if (!Number.isFinite(n) || n <= this.sheets || this.size === "infinite") return false;
    this.#sheets = Math.floor(n);
    this.#version++;
    return true;
  }

  get strokes(): readonly Stroke[] {
    return this.#strokes;
  }

  get version(): number {
    return this.#version;
  }

  add(s: Stroke): void {
    this.#do({ kind: "add", stroke: s });
  }

  /** Adds strokes on top, as one undo step. */
  insert(strokes: Stroke[]): void {
    if (strokes.length) this.#do({ kind: "insert", strokes: [...strokes] });
  }

  remove(ids: string[]): void {
    const wanted = new Set(ids);
    const items = this.#strokes.flatMap((stroke, index) => (wanted.has(stroke.id) ? [{ stroke, index }] : []));
    if (items.length) this.#do({ kind: "remove", items });
  }

  move(ids: string[], dx: number, dy: number): void {
    const present = ids.filter((id) => this.#strokes.some((s) => s.id === id));
    if (present.length && (dx !== 0 || dy !== 0)) this.#do({ kind: "move", ids: present, dx, dy });
  }

  /**
   * Redraws strokes with another pen: same raw samples, new pen (its smoothing, colour,
   * size...). Undoable; the stroke keeps its id and place in the drawing order.
   */
  restyle(ids: string[], pen: PenPreset): void {
    const wanted = new Set(ids);
    const items = this.#strokes
      .filter((s) => wanted.has(s.id))
      .map((before) => {
        // A shape keeps its even line: it takes the pen's ink and width only.
        if (!before.shape) return { before, after: { ...before, pen: structuredClone(pen) } };
        const p = shapePen(pen.ink, pen.size);
        return { before, after: { ...before, pen: p, raw: shapeRaw(before.shape, p.size) } };
      });
    if (items.length) this.#do({ kind: "restyle", items });
  }

  /** Puts changed strokes (same ids) in place of the old ones, as one undo step (reshaping a shape...). */
  edit(after: Stroke[]): void {
    const byId = new Map(this.#strokes.map((s) => [s.id, s]));
    const items = after.flatMap((a) => {
      const before = byId.get(a.id);
      return before && before !== a ? [{ before, after: a }] : [];
    });
    if (items.length) this.#do({ kind: "restyle", items });
  }

  /**
   * Replaces strokes with others in their place in the drawing order (the pixel eraser's
   * pieces; an empty list removes the stroke). Undoable as one step.
   */
  replace(changes: { id: string; after: Stroke[] }[]): void {
    const index = new Map(this.#strokes.map((s, i) => [s.id, i]));
    const items = changes.flatMap(({ id, after }) => {
      const i = index.get(id);
      return i === undefined ? [] : [{ before: this.#strokes[i]!, after, index: i }];
    });
    if (items.length) this.#do({ kind: "replace", items });
  }

  undo(): boolean {
    const c = this.#undo.pop();
    if (!c) return false;
    this.#revert(c);
    this.#redo.push(c);
    this.#version++;
    return true;
  }

  redo(): boolean {
    const c = this.#redo.pop();
    if (!c) return false;
    this.#apply(c);
    this.#undo.push(c);
    this.#version++;
    return true;
  }

  canUndo(): boolean {
    return this.#undo.length > 0;
  }

  canRedo(): boolean {
    return this.#redo.length > 0;
  }

  toPage(): Page {
    const specs = this.layout.specs as SheetSpec[] | undefined;
    return { id: this.id, size: this.size, sheets: this.sheets, strokes: [...this.#strokes], ...(specs?.length ? { sheetSpecs: specs } : {}) };
  }

  #do(c: Command): void {
    this.#apply(c);
    this.#undo.push(c);
    if (this.#undo.length > HISTORY_LIMIT) this.#undo.shift();
    this.#redo = [];
    this.#version++;
  }

  #apply(c: Command): void {
    switch (c.kind) {
      case "add":
        this.#strokes = [...this.#strokes, c.stroke];
        break;
      case "insert":
        this.#strokes = [...this.#strokes, ...c.strokes];
        break;
      case "remove": {
        const gone = new Set(c.items.map((i) => i.stroke.id));
        this.#strokes = this.#strokes.filter((s) => !gone.has(s.id));
        break;
      }
      case "move":
        this.#translate(c.ids, c.dx, c.dy);
        break;
      case "restyle":
        this.#replace(new Map(c.items.map((i) => [i.after.id, i.after])));
        break;
      case "replace": {
        const by = new Map(c.items.map((i) => [i.before.id, i.after]));
        this.#strokes = this.#strokes.flatMap((s) => by.get(s.id) ?? [s]);
        break;
      }
    }
  }

  #revert(c: Command): void {
    switch (c.kind) {
      case "add":
        this.#strokes = this.#strokes.filter((s) => s.id !== c.stroke.id);
        break;
      case "insert": {
        const gone = new Set(c.strokes.map((s) => s.id));
        this.#strokes = this.#strokes.filter((s) => !gone.has(s.id));
        break;
      }
      case "remove": {
        const next = [...this.#strokes];
        for (const { stroke, index } of [...c.items].sort((a, b) => a.index - b.index)) next.splice(index, 0, stroke);
        this.#strokes = next;
        break;
      }
      case "move":
        this.#translate(c.ids, -c.dx, -c.dy);
        break;
      case "restyle":
        this.#replace(new Map(c.items.map((i) => [i.before.id, i.before])));
        break;
      case "replace": {
        // Each stroke goes back where its first piece is; those erased whole, to their index.
        const owner = new Map(c.items.flatMap((it) => it.after.map((p) => [p.id, it] as const)));
        const back = new Set<Stroke>();
        const next = this.#strokes.flatMap((s) => {
          const it = owner.get(s.id);
          if (!it) return [s];
          if (back.has(it.before)) return [];
          back.add(it.before);
          return [it.before];
        });
        for (const it of [...c.items].sort((a, b) => a.index - b.index)) if (!back.has(it.before)) next.splice(it.index, 0, it.before);
        this.#strokes = next;
        break;
      }
    }
  }

  /** Swaps strokes by id, keeping their order. */
  #replace(by: Map<string, Stroke>): void {
    this.#strokes = this.#strokes.map((s) => by.get(s.id) ?? s);
  }

  #translate(ids: string[], dx: number, dy: number): void {
    const set = new Set(ids);
    this.#strokes = this.#strokes.map((s) =>
      set.has(s.id)
        ? {
            ...s,
            raw: s.raw.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })),
            ...(s.shape ? { shape: translateShape(s.shape, dx, dy) } : {}),
            ...(s.image ? { image: { ...s.image, a: { x: s.image.a.x + dx, y: s.image.a.y + dy }, b: { x: s.image.b.x + dx, y: s.image.b.y + dy } } } : {}),
          }
        : s,
    );
  }
}
