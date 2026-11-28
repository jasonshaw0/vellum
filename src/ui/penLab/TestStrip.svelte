<script lang="ts">
  import { onMount } from "svelte";
  import { LINE_SPACING, PAGE_WIDTH } from "../../engine/constants";
  import { buildStroke } from "../../engine/pipeline";
  import type { RawSample } from "../../engine/types";
  import { attachPenCapture } from "../../input/capture";
  import { drawStroke } from "../../render/draw";
  import type { PenPreset } from "../../pens/types";
  import type { Theme } from "../../styles/tokens";
  import Button from "../kit/Button.svelte";
  import SegmentedControl from "../kit/SegmentedControl.svelte";

  interface Props {
    pen: PenPreset;
    theme: Theme;
    paper: string;
    rule: string;
    onpressure: (p: number | null) => void;
  }
  let { pen, theme, paper, rule, onpressure }: Props = $props();

  const LINES = 5;
  const ZOOMS = [1, 1.5, 2, 3];

  let wrap: HTMLDivElement | undefined = $state();
  let below: HTMLCanvasElement | undefined = $state();
  let above: HTMLCanvasElement | undefined = $state();

  let zoom = $state(1.5);
  let cssWidth = $state(800);
  const scale = $derived((cssWidth / PAGE_WIDTH) * zoom);
  const cssHeight = $derived(Math.round((LINES + 0.5) * LINE_SPACING * scale));

  // Raw strokes are kept, never the smoothed result, so every setting change re-renders them.
  let strokes: RawSample[][] = [];
  let current: RawSample[] | null = null;
  let strokeCount = $state(0);
  let stats = $state({ samples: 0, points: 0, buildMs: 0, rate: 0 });
  let copied = $state("");
  let replayFrame = 0;

  function setup(c: HTMLCanvasElement, opts?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(cssWidth * dpr);
    c.height = Math.round(cssHeight * dpr);
    const ctx = c.getContext("2d", opts)!;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    return ctx;
  }

  let ctxBelow: CanvasRenderingContext2D | null = null;
  let ctxAbove: CanvasRenderingContext2D | null = null;

  function clear(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  }

  function drawPaper(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, PAGE_WIDTH, cssHeight / scale);
    ctx.strokeStyle = rule;
    ctx.lineWidth = 1 / scale;
    ctx.beginPath();
    for (let i = 1; i <= LINES; i++) {
      ctx.moveTo(0, i * LINE_SPACING);
      ctx.lineTo(PAGE_WIDTH, i * LINE_SPACING);
    }
    ctx.stroke();
    ctx.restore();
  }

  function redrawBelow(skipLast = false) {
    if (!ctxBelow) return;
    clear(ctxBelow);
    drawPaper(ctxBelow);
    const list = skipLast ? strokes.slice(0, -1) : strokes;
    list.forEach((raw, i) => drawStroke(ctxBelow!, buildStroke(raw, pen, { final: true, hand: scale }), pen, i + 1, theme));
  }

  function resize() {
    if (!below || !above) return;
    ctxBelow = setup(below);
    ctxAbove = setup(above, { desynchronized: true });
    redrawBelow();
  }

  // Re-render everything whenever the pen settings or the size change.
  $effect(() => {
    void pen;
    void theme;
    void paper;
    void rule;
    void scale;
    void cssHeight;
    resize();
  });

  function finish() {
    if (!current) return;
    const raw = current;
    current = null;
    if (ctxAbove) clear(ctxAbove);
    strokes.push(raw);
    strokeCount = strokes.length;
    const t0 = performance.now();
    const g = buildStroke(raw, pen, { final: true, hand: scale });
    const buildMs = performance.now() - t0;
    if (ctxBelow) drawStroke(ctxBelow, g, pen, strokes.length, theme);
    const duration = raw.length > 1 ? raw[raw.length - 1]!.t - raw[0]!.t : 0;
    stats = { samples: raw.length, points: g.points.length, buildMs, rate: duration > 0 ? Math.round(((raw.length - 1) / duration) * 1000) : 0 };
    onpressure(null);
  }

  function drawLive(raw: RawSample[]) {
    if (!ctxAbove) return;
    clear(ctxAbove);
    drawStroke(ctxAbove, buildStroke(raw, pen, { final: false, hand: scale }), pen, strokes.length + 1, theme);
  }

  function stopReplay() {
    if (replayFrame) {
      cancelAnimationFrame(replayFrame);
      replayFrame = 0;
      if (ctxAbove) clear(ctxAbove);
      redrawBelow();
    }
  }

  /** Replays the last stroke at its real speed, so stabiliser lag and the lift-time tidy-up are visible. */
  function replay() {
    stopReplay();
    const raw = strokes[strokes.length - 1];
    if (!raw || raw.length === 0) return;
    redrawBelow(true);
    const t0 = raw[0]!.t;
    const start = performance.now();
    const step = () => {
      const elapsed = performance.now() - start;
      const upto = raw.filter((s) => s.t - t0 <= elapsed);
      if (upto.length < raw.length) {
        drawLive(upto.length ? upto : [raw[0]!]);
        onpressure(upto[upto.length - 1]?.p ?? null);
        replayFrame = requestAnimationFrame(step);
      } else {
        replayFrame = 0;
        if (ctxAbove) clear(ctxAbove);
        redrawBelow();
        onpressure(null);
      }
    };
    replayFrame = requestAnimationFrame(step);
  }

  function clearAll() {
    stopReplay();
    strokes = [];
    strokeCount = 0;
    redrawBelow();
  }

  async function copyStrokes() {
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const data = strokes.map((s) => s.map((q) => ({ x: round(q.x), y: round(q.y), p: round(q.p), t: round(q.t) })));
    try {
      await navigator.clipboard.writeText(JSON.stringify(data));
      copied = `Copied ${data.length} stroke${data.length === 1 ? "" : "s"}`;
    } catch {
      copied = "Clipboard not available";
    }
    setTimeout(() => (copied = ""), 2500);
  }

  onMount(() => {
    // Resize on the next frame, and only on a real width change: resizing inside the
    // observer callback changes the observed box again and loops.
    let pending = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        const w = wrap ? Math.max(200, Math.floor(wrap.clientWidth)) : cssWidth;
        if (w !== cssWidth) cssWidth = w;
      });
    });
    if (wrap) ro.observe(wrap);
    const detach = attachPenCapture(
      above!,
      (cx, cy) => {
        const r = above!.getBoundingClientRect();
        return { x: (cx - r.left) / scale, y: (cy - r.top) / scale };
      },
      {
        onStart(s) {
          stopReplay();
          current = [s];
          drawLive(current);
          onpressure(s.p);
        },
        onMove(samples, predicted) {
          if (!current) return;
          current.push(...samples);
          drawLive(predicted.length ? current.concat(predicted) : current);
          onpressure(samples[samples.length - 1]?.p ?? null);
        },
        onEnd: finish,
        onCancel: finish,
      },
    );
    return () => {
      ro.disconnect();
      detach();
      stopReplay();
    };
  });
</script>

<div class="strip">
  <div class="toolbar">
    <Button size="sm" icon="undo" onclick={replay} disabled={strokeCount === 0}>Replay last</Button>
    <Button size="sm" icon="trash" onclick={clearAll} disabled={strokeCount === 0}>Clear</Button>
    <Button size="sm" icon="copy" variant="quiet" onclick={copyStrokes} disabled={strokeCount === 0} title="Copy raw pen data as JSON (for test fixtures)">Copy strokes</Button>
    <span class="copied">{copied}</span>
    <span class="grow"></span>
    <SegmentedControl label="Zoom" size="sm" value={String(zoom)} onchange={(v) => (zoom = Number(v))} options={ZOOMS.map((z) => ({ value: String(z), label: `${z}×` }))} />
  </div>
  <div class="canvases" bind:this={wrap} style:height="{cssHeight}px">
    <canvas bind:this={below} style:width="{cssWidth}px" style:height="{cssHeight}px"></canvas>
    <canvas bind:this={above} class="top" style:width="{cssWidth}px" style:height="{cssHeight}px"></canvas>
  </div>
  <p class="stats">
    {#if stats.samples}
      Last stroke: {stats.samples} samples → {stats.points} points · built in {stats.buildMs.toFixed(2)} ms · {stats.rate} reports/s
    {:else}
      Write on the strip to try this pen. Changing any setting re-draws what you wrote.
    {/if}
  </p>
</div>

<style>
  .strip {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.8rem;
  }
  .copied {
    color: var(--ui-muted);
  }
  .grow {
    flex: 1;
  }
  .canvases {
    position: relative;
    width: 100%;
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--paper);
    box-shadow: var(--shadow-page);
  }
  canvas {
    position: absolute;
    inset: 0;
    display: block;
  }
  .top {
    cursor: crosshair;
  }
  .stats {
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
</style>
