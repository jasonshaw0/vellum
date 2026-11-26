// Paints stroke geometry onto a 2D canvas.
import type { StrokeGeometry } from "../engine/types";
import type { PenPreset } from "../pens/types";
import { paintPrepared, prepareGeometry } from "./prepared";

export function drawStroke(ctx: CanvasRenderingContext2D, g: StrokeGeometry, pen: PenPreset, seed: number): void {
  paintPrepared(ctx, prepareGeometry(g, pen, seed));
}
