// Paints stroke geometry onto a 2D canvas.
import type { StrokeGeometry } from "../engine/types";
import type { PenPreset } from "../pens/types";
import type { Theme } from "../styles/tokens";
import { paintPrepared, prepareGeometry } from "./prepared";

export function drawStroke(ctx: CanvasRenderingContext2D, g: StrokeGeometry, pen: PenPreset, seed: number, theme: Theme): void {
  paintPrepared(ctx, prepareGeometry(g, pen, seed), theme);
}
