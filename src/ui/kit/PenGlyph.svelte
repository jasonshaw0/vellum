<script lang="ts" module>
  // Illustrated tools, drawn upright on a 40 × 240 grid with the tip at the top
  // (ported from the design system's PenGlyph). The ink-bearing parts take the tool's ink;
  // one highlight-to-shadow wash gives each barrel its roundness.
  export type ToolKind = "fountain" | "fineliner" | "brush" | "pencil" | "highlighter" | "eraser" | "lasso";
  let seq = 0;
</script>

<script lang="ts">
  import { inkCss, type InkRef } from "../../ink/inks";

  let {
    kind,
    ink = "navy",
    variant = "detailed",
    orientation = "up",
    length = 160,
  }: { kind: ToolKind; ink?: InkRef; variant?: "detailed" | "cartoon"; orientation?: "up" | "right"; length?: number } = $props();

  const gid = `vlpen${++seq}`;
  const f = $derived(`fill:${inkCss(ink)}`);
  const shade = `fill:url(#${gid})`;
  const k = $derived(length / 240);
  // Detailed art uses the pen-style eraser and the wand lasso; cartoon uses the block and rope.
  const eraserPen = $derived(variant === "detailed");
  const lassoWand = $derived(variant === "detailed");
</script>

{#snippet shapes()}
  {#if kind === "fountain"}
    <rect x="8" y="66" width="24" height="172" rx="12" style={f} />
    <rect x="8" y="66" width="24" height="172" rx="12" style={shade} />
    <rect x="7" y="62" width="26" height="6" rx="1.5" class="brass" />
    <rect x="8" y="150" width="24" height="3" class="brass" />
    <rect x="8" y="156" width="24" height="1.5" class="brass" />
    <rect x="15" y="92" width="10" height="26" rx="3" class="jet" />
    <rect x="17" y="96" width="6" height="18" rx="2" style={f} opacity="0.85" />
    <rect x="30" y="110" width="3.5" height="96" rx="1.75" class="brass" />
    <circle cx="31.75" cy="207" r="2.5" class="brass" />
    <path d="M14 40h12l1 22H13z" class="jet" />
    <path d="M20 3C24.5 13 27 26 27 40H13c0-14 2.5-27 7-37z" class="brass" />
    <path d="M20 3C24.5 13 27 26 27 40H13c0-14 2.5-27 7-37z" style={shade} />
    <path d="M20 7v20" class="slit" />
    <circle cx="20" cy="29" r="1.8" class="jet" />
  {:else if kind === "fineliner"}
    <rect x="19" y="2" width="2" height="18" rx="1" class="steel" />
    <path d="M16 20h8l3 28H13z" class="jet" />
    <rect x="11" y="48" width="18" height="30" rx="2" class="jet" />
    {#each [54, 60, 66, 72] as y (y)}<rect x="11" {y} width="18" height="1.5" class="rib" />{/each}
    <rect x="8" y="78" width="24" height="160" rx="10" class="jet" />
    <rect x="8" y="124" width="24" height="30" class="vellum" />
    <rect x="8" y="128" width="24" height="4" class="jet" />
    <rect x="12" y="138" width="10" height="2" class="jet" />
    <rect x="12" y="143" width="7" height="2" class="jet" />
    <rect x="8" y="100" width="24" height="5" style={f} />
    <rect x="8" y="48" width="24" height="190" rx="10" style={shade} />
  {:else if kind === "brush"}
    <path d="M14 80h12l2 156a8 8 0 0 1-16 0z" style={f} />
    <rect x="12" y="196" width="16" height="3" class="brass" />
    <rect x="12" y="202" width="16" height="1.5" class="brass" />
    <path d="M14 80h12l2 156a8 8 0 0 1-16 0z" style={shade} />
    <rect x="13" y="46" width="14" height="34" rx="2" class="brass" />
    {#each [52, 58, 72] as y (y)}<rect x="13" {y} width="14" height="1.5" class="rib" />{/each}
    <rect x="13" y="46" width="14" height="34" rx="2" style={shade} />
    <path d="M20 2c7 11 8.5 27 7 44H13c-1.5-17 0-33 7-44z" style={f} />
    <path d="M20 2c7 11 8.5 27 7 44H13c-1.5-17 0-33 7-44z" style={shade} />
  {:else if kind === "highlighter"}
    <rect x="8" y="62" width="24" height="176" rx="11" class="vellum" />
    <rect x="17" y="96" width="6" height="110" rx="3" style={f} />
    <rect x="8" y="56" width="24" height="8" style={f} />
    <rect x="11" y="30" width="18" height="26" rx="2" class="vellum" />
    <rect x="8" y="30" width="24" height="208" rx="11" style={shade} />
    <path d="M13 30V14L27 3v27z" style={f} />
    <path d="M13 30V14L27 3v27z" style={shade} />
  {:else if kind === "pencil"}
    <path d="M20 2l3 12h-6z" class="graphite" />
    <path d="M17 14h6l7 36H10z" class="wood" />
    <path d="M10 50l3-4 3 4 4-4 4 4 3-4 3 4z" class="lacquer" />
    <rect x="10" y="50" width="20" height="160" class="lacquer" />
    <rect x="17" y="50" width="6" height="160" class="facet" />
    <rect x="10" y="50" width="20" height="160" style={shade} />
    <rect x="9" y="210" width="22" height="16" class="steel" />
    <rect x="9" y="214" width="22" height="1.5" class="rib" />
    <rect x="9" y="220" width="22" height="1.5" class="rib" />
    <rect x="10" y="226" width="20" height="12" rx="5" class="eraser" />
  {:else if kind === "eraser"}
    {#if eraserPen}
      <rect x="14" y="4" width="12" height="38" rx="6" class="eraser" />
      <rect x="12" y="40" width="16" height="18" rx="2" class="steel" />
      <rect x="9" y="58" width="22" height="14" class="vellum" />
      <rect x="8" y="72" width="24" height="166" rx="11" class="slate" />
      <rect x="18" y="104" width="4" height="24" rx="2" class="jet" />
      <rect x="8" y="4" width="24" height="234" rx="11" style={shade} />
    {:else}
      <path d="M10 34L30 14v224H10z" class="eraser" />
      <path d="M10 34L30 14v8L10 42z" class="facet" />
      <rect x="14" y="120" width="10" height="56" rx="3" class="eraser-edge" />
      <path d="M10 34L30 14v224H10z" style={shade} />
    {/if}
  {:else if kind === "lasso"}
    {#if lassoWand}
      <ellipse cx="20" cy="36" rx="13" ry="30" class="rope" />
      <ellipse cx="20" cy="36" rx="13" ry="30" class="rope-twist" />
      <rect x="15" y="66" width="10" height="20" rx="2" class="brass" />
      <rect x="12" y="86" width="16" height="152" rx="8" class="walnut" />
      {#each [110, 120, 130, 140, 150, 160] as y (y)}<path d="M12 {y + 8}l16-8" class="wrap" />{/each}
      <rect x="12" y="66" width="16" height="172" rx="8" style={shade} />
    {:else}
      <ellipse cx="20" cy="40" rx="15" ry="34" class="rope" />
      <ellipse cx="20" cy="40" rx="15" ry="34" class="rope-twist" />
      <path d="M20 74c-8 22 10 34 2 58s-10 34 0 58" class="rope" />
      <path d="M20 74c-8 22 10 34 2 58s-10 34 0 58" class="rope-twist" />
      <circle cx="20" cy="75" r="4" class="brass" />
      {#each [200, 214, 228] as y (y)}
        <ellipse cx="20" cy={y} rx="13" ry="6" class="rope" />
        <ellipse cx="20" cy={y} rx="13" ry="6" class="rope-twist" />
      {/each}
    {/if}
  {/if}
{/snippet}

<svg
  class="vl-pen"
  viewBox={orientation === "up" ? "0 0 40 240" : "0 0 240 40"}
  width={orientation === "up" ? 40 * k : length}
  height={orientation === "up" ? length : 40 * k}
  aria-hidden="true"
>
  <defs>
    <linearGradient id={gid} x1="0" x2="1" y1="0" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0.22" />
      <stop offset="0.35" stop-color="#fff" stop-opacity="0.04" />
      <stop offset="0.7" stop-color="#000" stop-opacity="0.08" />
      <stop offset="1" stop-color="#000" stop-opacity="0.3" />
    </linearGradient>
  </defs>
  {#if orientation === "up"}
    {@render shapes()}
  {:else}
    <!-- Lying down, tip to the right (towards the page). -->
    <g transform="translate(240 0) rotate(90)">{@render shapes()}</g>
  {/if}
</svg>
