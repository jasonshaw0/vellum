// The calculator's pad and its results, kept for the whole session (closing the panel
// keeps them). The pad is an ordinary note document (infinite, dotted), written on with the
// same tools as the page. Solve groups its ink into lines (lines.ts), reads only lines whose
// ink changed since they were last read (Gemini), then works out every line in order (SymPy).
import { PageDoc } from "../doc/pageDoc";
import { emptyPage, type Stroke } from "../doc/types";
import type { BBox } from "../engine/types";
import { paintPrepared, prepareStroke } from "../render/prepared";
import { solveLines, type LineResult } from "./engine";
import { groupLines, type InkLine } from "./lines";
import { readError, readRows, type MathLine } from "./read";

export interface Answer {
  /** The line's ink when it was solved: the answer shows only while that ink is unchanged. */
  key: string;
  box: BBox;
  line: MathLine;
  result: LineResult;
}

export class CalcSession {
  readonly doc = new PageDoc(emptyPage("calculator", "infinite"));
  status: "idle" | "reading" | "solving" = $state("idle");
  /** A problem with the whole solve (no key, no network...). */
  error: string | null = $state(null);
  answers: Answer[] = $state.raw([]);
  /** What each line's ink was read as, by line key. */
  #read = new Map<string, MathLine>();

  /** The lines on the pad now; `unit` is about one line of writing (page units). */
  lines(unit: number): InkLine[] {
    return groupLines(this.doc.strokes, unit);
  }

  async solve(unit: number): Promise<void> {
    if (this.status !== "idle") return;
    const lines = this.lines(unit);
    this.error = null;
    if (!lines.length) {
      this.answers = [];
      return;
    }
    const unread = lines.filter((l) => !this.#read.has(l.key));
    try {
      if (unread.length) {
        this.status = "reading";
        const read = await readRows(unread.map((l) => lineImage(l.strokes)));
        unread.forEach((l, i) => this.#read.set(l.key, read[i]!));
      }
      this.status = "solving";
      const maths = lines.map((l) => this.#read.get(l.key)!);
      const out = await solveLines(maths);
      this.answers = lines.map((l, i) => ({ key: l.key, box: l.box, line: maths[i]!, result: out[i] ?? {} }));
    } catch (e) {
      this.error = readError(e);
    } finally {
      this.status = "idle";
    }
  }
}

/** One line's ink as a PNG (base64, black on white, cropped and scaled for reading). */
export function lineImage(strokes: Stroke[]): string {
  const prepared = strokes.map((s) => prepareStroke({ ...s, pen: { ...s.pen, ink: "#000000", opacity: 1 } }, true));
  const b = prepared.map((p) => p.geom.bbox).reduce((a, c) => ({ minX: Math.min(a.minX, c.minX), minY: Math.min(a.minY, c.minY), maxX: Math.max(a.maxX, c.maxX), maxY: Math.max(a.maxY, c.maxY) }));
  const pad = 12;
  const w = b.maxX - b.minX + 2 * pad, h = b.maxY - b.minY + 2 * pad;
  // Enough pixels to read small writing, not so many that the request grows.
  const scale = Math.min(3, 1600 / w, 480 / h);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.setTransform(scale, 0, 0, scale, (pad - b.minX) * scale, (pad - b.minY) * scale);
  for (const p of prepared) paintPrepared(ctx, p, "light");
  return c.toDataURL("image/png").split(",")[1]!;
}
