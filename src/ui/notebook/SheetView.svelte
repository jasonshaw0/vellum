<script lang="ts" module>
  import type { BBox } from "../../engine/types";
  import type { SheetBounds } from "../../doc/sheets";
  import type { SheetPaintOpts } from "../../paper/sheetPaint";
  import type { PreparedStroke } from "../../render/prepared";
  import type { Theme } from "../../styles/tokens";
  import type { ViewTransform } from "../../view/mapper";

  export interface SheetPaint extends SheetPaintOpts {
    theme: Theme;
  }
  export type Overlay = (ctx: CanvasRenderingContext2D, view: ViewTransform) => void;
</script>

<script lang="ts">
  // One view onto the current sheet: the paper and committed ink on the lower canvas,
  // the live stroke, selection and tool overlays on the upper one. Used for the page and
  // for the writing strip (a magnified view of the zoom box).
  import { paintSheet } from "../../paper/sheetPaint";
  import { assets } from "../../render/assets";
  import { pdfPages } from "../../render/pdf";
  import { paintPrepared, paintStrokes } from "../../render/prepared";
  import { COLORS } from "../../styles/tokens";

  interface Props {
    view: ViewTransform;
    sheet: SheetBounds;
    prepared: PreparedStroke[];
    /** Bumped on every change to the note. */
    version: number;
    paint: SheetPaint;
    live?: PreparedStroke | null;
    fade?: Set<string>;
    selection?: BBox | null;
    selectionColor?: string;
    overlay?: Overlay | null;
    /** Bumped when fonts finish loading (the header is canvas text). */
    fontsVersion?: number;
  }
  let { view, sheet, prepared, version, paint, live = null, fade = new Set(), selection = null, selectionColor = COLORS.light.oxblood, overlay = null, fontsVersion = 0 }: Props =
    $props();

  let below: HTMLCanvasElement | undefined = $state();
  let above: HTMLCanvasElement | undefined = $state();

  // Plain 2D contexts: a "desynchronized" (low-latency) canvas can be shown as an opaque
  // layer by WebView2, which turned the strip black and hid the ink beneath it.
  function fit(c: HTMLCanvasElement): CanvasRenderingContext2D {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(view.rect.w * dpr));
    const h = Math.max(1, Math.round(view.rect.h * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const k = dpr * view.scale;
    ctx.setTransform(k, 0, 0, k, -view.origin.x * k, -view.origin.y * k);
    return ctx;
  }

  function visible() {
    const x0 = view.origin.x, y0 = view.origin.y;
    return { minX: x0, minY: y0, maxX: x0 + view.rect.w / view.scale, maxY: y0 + view.rect.h / view.scale };
  }

  function drawBelow() {
    if (!below) return;
    const ctx = fit(below);
    const v = visible();
    paintSheet(ctx, sheet, v, { ...paint, scale: view.scale });
    // A PDF sheet: the page over the paper (the margin beside it keeps the paper's pattern).
    pdfPages.paint(ctx, sheet, v, view.scale * (window.devicePixelRatio || 1), viewer, COLORS[paint.theme]["paper-shade"]);
    // Ink stays on its sheet: clip to it, so a stroke that runs off the bottom is cut at the edge.
    ctx.save();
    ctx.beginPath();
    ctx.rect(-1e5, sheet.top, 2e5, Number.isFinite(sheet.bottom) ? sheet.bottom - sheet.top : 1e9);
    ctx.clip();
    const inView = prepared.filter((p) => {
      const b = p.geom.bbox;
      return !(b.maxX < v.minX || b.minX > v.maxX || b.maxY < v.minY || b.minY > v.maxY);
    });
    paintStrokes(ctx, inView, paint.theme, fade);
    ctx.restore();
  }

  function drawAbove() {
    if (!above) return;
    const ctx = fit(above);
    // A highlighter shows see-through while drawn; once down it sits under the ink.
    if (live) paintPrepared(ctx, live, paint.theme, live.pen.layer === "under" ? 0.55 : 1);
    if (selection) {
      ctx.save();
      ctx.strokeStyle = selectionColor;
      ctx.lineWidth = 1.5 / view.scale;
      ctx.setLineDash([6 / view.scale, 4 / view.scale]);
      const pad = 6 / view.scale;
      ctx.strokeRect(selection.minX - pad, selection.minY - pad, selection.maxX - selection.minX + 2 * pad, selection.maxY - selection.minY + 2 * pad);
      ctx.restore();
    }
    if (overlay) {
      ctx.save();
      overlay(ctx, view);
      ctx.restore();
    }
  }

  // Pictures arrive after their file is read: paint again when one does.
  let pictures = $state(0);
  $effect(() => assets.subscribe(() => pictures++));
  // So do renders of this sheet's PDF page.
  const viewer = `view-${Math.random().toString(36).slice(2)}`;
  $effect(() => pdfPages.subscribe((asset, page) => sheet.pdf?.asset === asset && sheet.pdf.page === page && pictures++));

  $effect(() => {
    void [version, prepared, fade, view, sheet, paint, fontsVersion, pictures];
    drawBelow();
  });

  $effect(() => {
    void [live, selection, overlay, view, paint.theme];
    drawAbove();
  });
</script>

<div class="view" style:left="{view.rect.x}px" style:top="{view.rect.y}px" style:width="{view.rect.w}px" style:height="{view.rect.h}px">
  <canvas bind:this={below}></canvas>
  <canvas bind:this={above}></canvas>
</div>

<style>
  .view {
    position: absolute;
    overflow: hidden;
    pointer-events: none;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }
</style>
