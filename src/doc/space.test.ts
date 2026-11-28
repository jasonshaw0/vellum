import { describe, expect, it } from "vitest";
import { HEADER_BAND } from "../engine/constants";
import { BUILTINS } from "../pens/builtins";
import { imageStroke } from "./image";
import { PageDoc } from "./pageDoc";
import { shapePen, shapeStroke } from "./shapes";
import { lastLine, SHEET_HEIGHT, sheetBounds, type SheetLayout } from "./sheets";
import { applySpace, guideAt, planSpace, shiftTop, snapLines, spaceGrid, spaceMoves } from "./space";
import type { Stroke } from "./types";

const P = 40;
const A4: SheetLayout = { size: "a4" };
const H = SHEET_HEIGHT.a4; // 1584
const L = lastLine(A4, P); // 35 lines on a sheet
const BAND = L * P; // 1400: rule 0 to the last rule
const R0 = HEADER_BAND; // rule 0 of sheet 0
const R1 = H + HEADER_BAND; // rule 0 of sheet 1

/** An ink stroke from y0 down to y1 (top y0, bottom y1). */
const ink = (id: string, y0: number, y1 = y0 + 20, x = 100): Stroke => ({
  id,
  raw: [
    { x, y: y0, p: 0.5, t: 0 },
    { x: x + 30, y: y1, p: 0.5, t: 8 },
  ],
  pen: structuredClone(BUILTINS[0]!),
  seed: 1,
});
const top = (s: Stroke) => Math.min(...s.raw.map((q) => q.y));

describe("space: the grid", () => {
  it("is line space on plain sheets, plain y on PDF and infinite notes", () => {
    expect(spaceGrid(A4, P).mode).toBe("line");
    expect(spaceGrid({ size: "infinite" }, P).mode).toBe("plain");
    expect(spaceGrid({ size: "a4", specs: [{ h: 800 }] }, P).mode).toBe("plain");
  });

  it("puts the guide on the nearest rule, kept between the first and last rules", () => {
    const g = spaceGrid(A4, P);
    expect(guideAt(g, R0 + 3 * P + 12)).toBe(R0 + 3 * P);
    expect(guideAt(g, R0 + 3 * P + 25)).toBe(R0 + 4 * P);
    // In the header band: rule 0; in the foot band: the last rule.
    expect(guideAt(g, 10)).toBe(R0);
    expect(guideAt(g, H - 5)).toBe(R0 + BAND);
    // On sheet 1.
    expect(guideAt(g, R1 + 2 * P - 3)).toBe(R1 + 2 * P);
  });

  it("on a PDF sheet the rules run from its top; on infinite paper from the header", () => {
    const pdf = spaceGrid({ size: "a4", specs: [{ h: 830 }, { h: 600 }] }, P);
    expect(guideAt(pdf, 61)).toBe(80);
    // Sheet 1 starts at 830: its rules are 830 + n·40.
    expect(guideAt(pdf, 830 + 95)).toBe(830 + 80);
    const inf = spaceGrid({ size: "infinite" }, P);
    expect(guideAt(inf, 5000)).toBe(HEADER_BAND + Math.round((5000 - HEADER_BAND) / P) * P);
  });

  it("snaps a drag to whole lines", () => {
    const g = spaceGrid(A4, P);
    expect(snapLines(g, 19)).toBe(0);
    expect(snapLines(g, 21)).toBe(1);
    expect(snapLines(g, 101)).toBe(3);
    expect(snapLines(g, -61)).toBe(-2);
    expect(Object.is(snapLines(g, -5), -0)).toBe(false);
  });
});

describe("space: line space across a sheet break", () => {
  const g = spaceGrid(A4, P);

  it("within a sheet, a stroke moves down by the lines inserted", () => {
    expect(shiftTop(g, R0 + 5 * P + 7, 3)).toBe(R0 + 8 * P + 7);
  });

  it("past the last line, content continues on the next sheet's first line", () => {
    // The last row of sheet 0 (between the last two rules), one line down: sheet 1's first row.
    expect(shiftTop(g, R0 + BAND - P + 10, 1)).toBe(R1 + 10);
    expect(shiftTop(g, R0 + BAND - 2 * P + 10, 3)).toBe(R1 + P + 10);
    // And back up again.
    expect(shiftTop(g, R1 + 10, -1)).toBe(R0 + BAND - P + 10);
  });

  it("whole sheets of lines carry content to the same place on a later sheet", () => {
    expect(shiftTop(g, R0 + 4 * P, L)).toBe(R1 + 4 * P);
    expect(shiftTop(g, R0 + 4 * P, 2 * L)).toBe(2 * H + HEADER_BAND + 4 * P);
  });

  it("content in a foot band or a header moves with the line it sits by", () => {
    // In sheet 0's foot band: below its last rule; one line down is below sheet 1's first rule.
    expect(shiftTop(g, R0 + BAND + 12, 1)).toBe(R1 + P + 12);
    // Zero lines leaves anything where it is.
    expect(shiftTop(g, R0 + BAND + 12, 0)).toBe(R0 + BAND + 12);
    expect(shiftTop(g, H + 30, 0)).toBe(H + 30);
    // In sheet 1's header: it keeps its place above rule 0 as rule 0 moves down.
    expect(shiftTop(g, H + 30, 2)).toBe(R1 + 2 * P - (R1 - (H + 30)));
  });

  it("each stroke moves rigidly by its top's offset", () => {
    const s = ink("a", R0 + BAND - P + 10, R0 + BAND + 30);
    const plan = planSpace(g, [s], R0 + BAND - P);
    const [m] = spaceMoves(g, plan, 1);
    expect(m!.dy).toBe(R1 + 10 - (R0 + BAND - P + 10));
    const [moved] = applySpace([m!]);
    expect(moved!.raw.map((q) => q.y)).toEqual(s.raw.map((q) => q.y + m!.dy));
    expect(moved!.raw.map((q) => q.x)).toEqual(s.raw.map((q) => q.x));
    expect(moved!.id).toBe("a");
  });
});

describe("space: what moves", () => {
  const g = spaceGrid(A4, P);

  it("moves strokes whose top is below the guide, not those that start above it", () => {
    const above = ink("above", R0 + P, R0 + 6 * P); // reaches past the guide but starts above
    const below = ink("below", R0 + 4 * P + 5);
    const plan = planSpace(g, [above, below], R0 + 4 * P);
    expect(plan.movers.map((s) => s.id)).toEqual(["below"]);
    const moved = applySpace(spaceMoves(g, plan, 2));
    expect(moved.map((s) => s.id)).toEqual(["below"]);
    expect(top(moved[0]!)).toBe(R0 + 6 * P + 5);
  });

  it("moves shapes and images with their geometry", () => {
    const pen = shapePen("carbon", 2);
    const rect = shapeStroke("r", { kind: "rect", a: { x: 100, y: 400 }, b: { x: 300, y: 480 }, fill: "none" }, pen, 1);
    const pic = imageStroke("p", { asset: "x.png", mime: "image/png", a: { x: 100, y: 600 }, b: { x: 300, y: 700 }, rot: 0, flipX: false, flipY: false });
    const plan = planSpace(g, [rect, pic], 360);
    const [r, i] = applySpace(spaceMoves(g, plan, 1));
    expect(r!.shape!.a.y).toBe(440);
    expect(r!.shape!.b.y).toBe(520);
    expect(i!.image!.a.y).toBe(640);
    expect(i!.image!.b.y).toBe(740);
  });
});

describe("space: removing", () => {
  const g = spaceGrid(A4, P);

  it("stops when the content below reaches the rule the content above ends at", () => {
    // Writing on rule 3 (row 2, descenders into row 3); more on rule 8 (row 7, ascenders poking up).
    const a = ink("a", R0 + 2 * P + 8, R0 + 3 * P + 12);
    const b = ink("b", R0 + 7 * P - 4, R0 + 8 * P + 10);
    const plan = planSpace(g, [a, b], R0 + 5 * P);
    // b can come up to row 3 (4 lines), sharing the row a's descenders hang into.
    expect(plan.minLines).toBe(-4);
    expect(snapLines(g, -400)).toBeLessThan(plan.minLines);
    const [m] = spaceMoves(g, plan, -10);
    expect(m!.dy).toBe(-4 * P);
  });

  it("can't remove space through content that crosses the guide", () => {
    const tall = ink("tall", R0 + P, R0 + 6 * P);
    const below = ink("below", R0 + 7 * P);
    expect(planSpace(g, [tall, below], R0 + 5 * P).minLines).toBe(-1);
    expect(planSpace(g, [tall, below], R0 + 7 * P).minLines).toBe(-1);
    const crossing = ink("x", R0 + 6 * P, R0 + 9 * P);
    expect(planSpace(g, [tall, crossing, ink("y", R0 + 9 * P + 4)], R0 + 7 * P).minLines).toBe(0);
  });

  it("with nothing above, content can rise to the first line", () => {
    const plan = planSpace(g, [ink("b", R0 + 6 * P + 3)], R0 + 2 * P);
    expect(plan.minLines).toBe(-6);
    expect(shiftTop(g, R0 + 6 * P + 3, plan.minLines)).toBe(R0 + 3);
  });

  it("pulls content back across a sheet break", () => {
    const a = ink("a", R0 + BAND - 3 * P + 4, R0 + BAND - 2 * P - 4);
    const b = ink("b", R1 + 2 * P + 4);
    const plan = planSpace(g, [a, b], R1);
    // a sits on sheet 0's third-last rule; b may come up to the row beneath it.
    expect(plan.minLines).toBe(-4);
    expect(shiftTop(g, R1 + 2 * P + 4, -4)).toBe(R0 + BAND - 2 * P + 4);
  });

  it("with nothing below, there is nothing to move", () => {
    const plan = planSpace(g, [ink("a", R0 + P)], R0 + 5 * P);
    expect(plan.movers).toHaveLength(0);
    expect(spaceMoves(g, plan, 3)).toEqual([]);
  });
});

describe("space: PDF notes", () => {
  const layout: SheetLayout = { size: "a4", specs: [{ h: 830, pdf: { asset: "a.pdf", page: 0, rect: { x: 0, y: 0, w: 1120, h: 830 } } }, { h: 830 }] };
  const g = spaceGrid(layout, P);

  it("moves content in plain y, across the PDF pages and onto plain sheets after them", () => {
    expect(shiftTop(g, 800, 2)).toBe(880);
    const s = ink("a", 1600);
    const plan = planSpace(g, [s], 1560);
    const [moved] = applySpace(spaceMoves(g, plan, 3));
    expect(top(moved!)).toBe(1720);
    // 1720 is past both PDF pages (830 + 830 = 1660): the first plain sheet.
    expect(sheetBounds(layout, 2).top).toBe(1660);
  });

  it("removal is clamped the same way, in plain y", () => {
    const a = ink("a", 300, 362);
    const b = ink("b", 500);
    const plan = planSpace(g, [a, b], guideAt(g, 420));
    // a ends nearest the rule at 360; b (row 480-520) may come up to the row below it.
    expect(plan.minLines).toBe(-3);
    // With nothing above, content stops at the top of the note.
    expect(planSpace(g, [ink("c", 130)], 120).minLines).toBe(-3);
  });
});

describe("space: infinite notes", () => {
  const g = spaceGrid({ size: "infinite" }, P);
  it("move in plain y, without end", () => {
    expect(shiftTop(g, 9000, 50)).toBe(11000);
    const plan = planSpace(g, [ink("a", 200, 230), ink("b", 400)], guideAt(g, 290));
    expect(plan.minLines).toBe(-4);
  });
});

describe("space: undo", () => {
  it("is one undo step in the note", () => {
    const g = spaceGrid(A4, P);
    const a = ink("a", R0 + P);
    const b = ink("b", R0 + 10 * P);
    const c = ink("c", R0 + BAND - P + 5);
    const doc = new PageDoc({ id: "n", size: "a4", sheets: 1, strokes: [a, b, c] });
    const plan = planSpace(g, doc.strokes, R0 + 5 * P);
    doc.edit(applySpace(spaceMoves(g, plan, 2)));
    expect(top(doc.strokes[1]!)).toBe(R0 + 12 * P);
    expect(top(doc.strokes[2]!)).toBe(R1 + P + 5);
    expect(doc.sheets).toBe(2);
    expect(doc.undo()).toBe(true);
    expect(doc.strokes).toEqual([a, b, c]);
    expect(doc.sheets).toBe(1);
    expect(doc.canUndo()).toBe(false);
  });
});
