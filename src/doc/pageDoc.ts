// A day page with an undo/redo history. Strokes are never mutated: changes
// replace Stroke objects, so render caches keyed on object identity stay valid.
import type { Page, Stroke } from "./types";

type Command =
  | { kind: "add"; stroke: Stroke }
  | { kind: "remove"; items: { stroke: Stroke; index: number }[] }
  | { kind: "move"; ids: string[]; dx: number; dy: number };

const HISTORY_LIMIT = 500;

export class PageDoc {
  readonly date: string;
  #strokes: Stroke[];
  #undo: Command[] = [];
  #redo: Command[] = [];
  #version = 0;

  constructor(page: Page) {
    this.date = page.date;
    this.#strokes = [...page.strokes];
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

  remove(ids: string[]): void {
    const wanted = new Set(ids);
    const items = this.#strokes.flatMap((stroke, index) => (wanted.has(stroke.id) ? [{ stroke, index }] : []));
    if (items.length) this.#do({ kind: "remove", items });
  }

  move(ids: string[], dx: number, dy: number): void {
    const present = ids.filter((id) => this.#strokes.some((s) => s.id === id));
    if (present.length && (dx !== 0 || dy !== 0)) this.#do({ kind: "move", ids: present, dx, dy });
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
    return { date: this.date, strokes: [...this.#strokes] };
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
      case "remove": {
        const gone = new Set(c.items.map((i) => i.stroke.id));
        this.#strokes = this.#strokes.filter((s) => !gone.has(s.id));
        break;
      }
      case "move":
        this.#translate(c.ids, c.dx, c.dy);
        break;
    }
  }

  #revert(c: Command): void {
    switch (c.kind) {
      case "add":
        this.#strokes = this.#strokes.filter((s) => s.id !== c.stroke.id);
        break;
      case "remove": {
        const next = [...this.#strokes];
        for (const { stroke, index } of [...c.items].sort((a, b) => a.index - b.index)) next.splice(index, 0, stroke);
        this.#strokes = next;
        break;
      }
      case "move":
        this.#translate(c.ids, -c.dx, -c.dy);
        break;
    }
  }

  #translate(ids: string[], dx: number, dy: number): void {
    const set = new Set(ids);
    this.#strokes = this.#strokes.map((s) =>
      set.has(s.id) ? { ...s, raw: s.raw.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy })) } : s,
    );
  }
}
