<script lang="ts" module>
  // The seven tools as drawn in the design file (Figma "Tool/Cartoon/*"), used as they are:
  // 48 × 240, tip up. Their colours are part of the drawing; a tool's ink is shown beside it.
  import brush from "../../assets/tools/brush.svg";
  import eraser from "../../assets/tools/eraser.svg";
  import fineliner from "../../assets/tools/fineliner.svg";
  import fountain from "../../assets/tools/fountain.svg";
  import highlighter from "../../assets/tools/highlighter.svg";
  import lasso from "../../assets/tools/lasso.svg";
  import pencil from "../../assets/tools/pencil.svg";
  import shape from "../../assets/tools/shape.svg";
  import type { ToolKind } from "../../settings/types";

  const ART: Record<ToolKind, string> = { fountain, fineliner, brush, pencil, highlighter, shape, eraser, lasso };
  /** Width / length of the drawings. */
  export const GLYPH_RATIO = 48 / 240;
</script>

<script lang="ts">
  let { kind, orientation = "up", length = 160 }: { kind: ToolKind; orientation?: "up" | "right"; length?: number } = $props();
  const thick = $derived(length * GLYPH_RATIO);
</script>

{#if orientation === "up"}
  <img class="glyph" src={ART[kind]} alt="" width={thick} height={length} draggable="false" />
{:else}
  <!-- Lying down, tip to the right: the drawing turned a quarter clockwise about its centre. -->
  <span class="lying" style:width="{length}px" style:height="{thick}px" aria-hidden="true">
    <img
      src={ART[kind]}
      alt=""
      width={thick}
      height={length}
      draggable="false"
      style:left="{(length - thick) / 2}px"
      style:top="{(thick - length) / 2}px"
    />
  </span>
{/if}

<style>
  .glyph {
    display: block;
    flex: none;
    pointer-events: none;
  }
  .lying {
    position: relative;
    display: block;
    flex: none;
    pointer-events: none;
  }
  .lying img {
    position: absolute;
    transform: rotate(90deg);
  }
</style>
