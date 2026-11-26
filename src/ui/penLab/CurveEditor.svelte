<script lang="ts">
  import { applyCurve, type Curve } from "../../engine/pressure";

  interface Props {
    curve: Curve;
    disabled?: boolean;
    /** Raw pressure of the latest sample, shown as a live dot on the curve. */
    livePressure?: number | null;
    onchange: (c: Curve) => void;
  }
  let { curve, disabled = false, livePressure = null, onchange }: Props = $props();

  const SIZE = 160;
  const PAD = 10;
  const inner = SIZE - 2 * PAD;
  const sx = (x: number) => PAD + x * inner;
  const sy = (y: number) => PAD + (1 - y) * inner;

  let svg: SVGSVGElement | undefined = $state();
  let dragging: 0 | 1 | null = null;

  const path = $derived(
    `M${sx(0)},${sy(0)} C${sx(curve[0])},${sy(curve[1])} ${sx(curve[2])},${sy(curve[3])} ${sx(1)},${sy(1)}`,
  );
  const live = $derived(livePressure === null ? null : { x: sx(livePressure), y: sy(applyCurve(livePressure, curve)) });

  function start(e: PointerEvent, handle: 0 | 1) {
    if (disabled) return;
    dragging = handle;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent) {
    if (dragging === null || !svg) return;
    const r = svg.getBoundingClientRect();
    const k = SIZE / r.width;
    const x = Math.min(1, Math.max(0, ((e.clientX - r.left) * k - PAD) / inner));
    const y = Math.min(1, Math.max(0, 1 - ((e.clientY - r.top) * k - PAD) / inner));
    const next: Curve = [...curve];
    next[dragging * 2] = Math.round(x * 100) / 100;
    next[dragging * 2 + 1] = Math.round(y * 100) / 100;
    onchange(next);
  }
</script>

<svg
  bind:this={svg}
  viewBox="0 0 {SIZE} {SIZE}"
  class:disabled
  onpointermove={move}
  onpointerup={() => (dragging = null)}
  onpointercancel={() => (dragging = null)}
  role="img"
  aria-label="Pressure curve: input pressure across, output width up"
>
  <rect x={PAD} y={PAD} width={inner} height={inner} class="frame" />
  {#each [0.25, 0.5, 0.75] as g (g)}
    <line x1={sx(g)} y1={PAD} x2={sx(g)} y2={SIZE - PAD} class="grid" />
    <line x1={PAD} y1={sy(g)} x2={SIZE - PAD} y2={sy(g)} class="grid" />
  {/each}
  <line x1={sx(0)} y1={sy(0)} x2={sx(curve[0])} y2={sy(curve[1])} class="arm" />
  <line x1={sx(1)} y1={sy(1)} x2={sx(curve[2])} y2={sy(curve[3])} class="arm" />
  <path d={path} class="curve" />
  {#if live}
    <circle cx={live.x} cy={live.y} r="3.5" class="live" />
  {/if}
  {#each [0, 1] as const as h (h)}
    <circle
      cx={sx(curve[h * 2]!)}
      cy={sy(curve[h * 2 + 1]!)}
      r="6"
      class="handle"
      role="slider"
      tabindex="-1"
      aria-label="Curve control point {h + 1}"
      aria-valuenow={curve[h * 2 + 1]}
      onpointerdown={(e) => start(e, h)}
    />
  {/each}
</svg>

<style>
  svg {
    width: 100%;
    max-width: 200px;
    touch-action: none;
    display: block;
  }
  .frame {
    fill: var(--paper);
    stroke: var(--paper-line);
  }
  .grid {
    stroke: var(--paper-line);
    stroke-dasharray: 2 3;
  }
  .arm {
    stroke: var(--paper-muted);
  }
  .curve {
    fill: none;
    stroke: var(--paper-ink);
    stroke-width: 2;
  }
  .handle {
    fill: var(--accent);
    cursor: grab;
  }
  .live {
    fill: #d6453d;
  }
  .disabled .handle {
    fill: var(--paper-muted);
    cursor: default;
  }
</style>
