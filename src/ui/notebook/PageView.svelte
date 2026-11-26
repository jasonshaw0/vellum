<script lang="ts">
  import { LINE_SPACING, PAGE_WIDTH } from "../../engine/constants";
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
  }
  let { prepared, version, view, live = null, fade = new Set(), selection = null, overlay = null, frame = false }: Props = $props();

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
    ctx.fillStyle = "#fffdf7";
    const top = Math.max(0, v.minY);
    ctx.fillRect(Math.max(0, v.minX), top, Math.min(PAGE_WIDTH, v.maxX) - Math.max(0, v.minX), v.maxY - top);
    ctx.strokeStyle = "#b9c7dd";
    ctx.lineWidth = 1 / view.scale;
    ctx.beginPath();
    for (let y = Math.max(1, Math.ceil(v.minY / LINE_SPACING)) * LINE_SPACING; y <= v.maxY; y += LINE_SPACING) {
      ctx.moveTo(0, y);
      ctx.lineTo(PAGE_WIDTH, y);
    }
    ctx.stroke();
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
