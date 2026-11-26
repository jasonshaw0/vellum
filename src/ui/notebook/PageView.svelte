<script lang="ts">
  import { PAGE_WIDTH } from "../../engine/constants";
  import { paperGeometry } from "../../paper/pattern";
  import { DEFAULT_SETTINGS } from "../../settings/defaults";
  import type { PaperSettings } from "../../settings/types";
  import type { BBox } from "../../engine/types";
  import { paintPrepared, type PreparedStroke } from "../../render/prepared";
  import type { ViewTransform } from "../../view/mapper";

  interface Props {
    /** Committed strokes in drawing order. */
    prepared: PreparedStroke[];
    /** Bumped by the page on every change; triggers a redraw of committed strokes. */
    version: number;
    view: ViewTransform;
    live?: PreparedStroke | null;
    /** Stroke ids drawn faded (eraser preview, strokes being moved). */
    fade?: Set<string>;
    selection?: BBox | null;
    /** Extra drawing on the top canvas, in page units (lasso path, box frame, eraser ring...). */
    overlay?: ((ctx: CanvasRenderingContext2D, view: ViewTransform) => void) | null;
    frame?: boolean;
    paper?: PaperSettings;
  }
  let { prepared, version, view, live = null, fade = new Set(), selection = null, overlay = null, frame = false, paper = DEFAULT_SETTINGS.paper }: Props = $props();

  let below: HTMLCanvasElement | undefined = $state();
  let above: HTMLCanvasElement | undefined = $state();
  const FADED = 0.25;

  function fit(c: HTMLCanvasElement): CanvasRenderingContext2D {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(view.rect.w * dpr));
    const h = Math.max(1, Math.round(view.rect.h * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext("2d", c === above ? { desynchronized: true } : undefined)!;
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
    const left = Math.max(0, v.minX), right = Math.min(PAGE_WIDTH, v.maxX), top = Math.max(0, v.minY);
    ctx.fillStyle = paper.paperColor;
    // The strip box can start slightly above the page: paint that part as plain paper (no lines).
    if (v.minY < 0) ctx.fillRect(left, v.minY, right - left, -v.minY);
    ctx.fillRect(left, top, right - left, v.maxY - top);
    const g = paperGeometry(paper, v.minY, v.maxY);
    ctx.save();
    ctx.globalAlpha = paper.lineStrength;
    if (g.dots) {
      ctx.fillStyle = paper.lineColor;
      ctx.beginPath();
      const r = 1.2 / view.scale;
      for (const x of g.cols) for (const y of g.rows) {
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    } else {
      ctx.strokeStyle = paper.lineColor;
      ctx.lineWidth = 1 / view.scale;
      ctx.beginPath();
      for (const y of g.rows) {
        ctx.moveTo(0, y);
        ctx.lineTo(PAGE_WIDTH, y);
      }
      for (const x of g.cols) {
        ctx.moveTo(x, top);
        ctx.lineTo(x, v.maxY);
      }
      ctx.stroke();
    }
    ctx.restore();
    if (g.marginX !== null) {
      ctx.strokeStyle = "rgba(214,69,61,0.45)";
      ctx.lineWidth = 1 / view.scale;
      ctx.beginPath();
      ctx.moveTo(g.marginX, top);
      ctx.lineTo(g.marginX, v.maxY);
      ctx.stroke();
    }
    for (const p of prepared) {
      const b = p.geom.bbox;
      if (b.maxX < v.minX || b.minX > v.maxX || b.maxY < v.minY || b.minY > v.maxY) continue;
      paintPrepared(ctx, p, fade.has(p.id) ? FADED : 1);
    }
  }

  function drawAbove() {
    if (!above) return;
    const ctx = fit(above);
    if (live) paintPrepared(ctx, live);
    if (selection) {
      ctx.save();
      ctx.strokeStyle = "#3b5bab";
      ctx.lineWidth = 1.5 / view.scale;
      ctx.setLineDash([6 / view.scale, 4 / view.scale]);
      const pad = 4 / view.scale;
      ctx.strokeRect(selection.minX - pad, selection.minY - pad, selection.maxX - selection.minX + 2 * pad, selection.maxY - selection.minY + 2 * pad);
      ctx.restore();
    }
    if (overlay) {
      ctx.save();
      overlay(ctx, view);
      ctx.restore();
    }
  }

  $effect(() => {
    void version;
    void prepared;
    void fade;
    void view;
    void paper.pattern;
    void paper.paperColor;
    void paper.lineColor;
    void paper.lineStrength;
    void paper.spacing;
    void paper.marginLine;
    drawBelow();
  });

  $effect(() => {
    void live;
    void selection;
    void overlay;
    void view;
    drawAbove();
  });
</script>

<div
  class="view"
  class:frame
  style:left="{view.rect.x}px"
  style:top="{view.rect.y}px"
  style:width="{view.rect.w}px"
  style:height="{view.rect.h}px"
>
  <canvas bind:this={below}></canvas>
  <canvas bind:this={above}></canvas>
</div>

<style>
  .view {
    position: absolute;
    overflow: hidden;
    pointer-events: none;
  }
  .frame {
    outline: 2px solid #d6453d;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
  }
</style>
