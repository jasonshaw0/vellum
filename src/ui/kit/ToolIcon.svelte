<script lang="ts" module>
  // Line icons for the tools, where a full drawing won't fit (minimal toolbar, menus, settings).
  const TOOL_ICONS = {
    fountain: ["M11.5 3.5 16.5 8.5 10 15 4 16 5 10z", "M5 10l5 5", "M9.25 9.25h.01", "M4 16l5.25-5.25"],
    fineliner: ["M13.5 3.5l3 3L7 16H4v-3z", "M11.5 5.5l3 3"],
    brush: ["M16.5 3.5 9 11", "M9 11c-2-1-4.5 0-5 2.5-.3 1.6-.8 2.4-1.5 3 2.5.5 5.5.3 6.8-1.6.9-1.3.6-2.9-.3-3.9z"],
    pencil: ["M13.5 3.5l3 3L7 16l-3.5.5L4 13z", "M11.5 5.5l3 3", "M4 13l3 3"],
    highlighter: ["M12 3.5l4.5 4.5-6 6L6 9.5z", "M6 9.5 4.5 13l2.5 2.5 3.5-1.5", "M3 17h6"],
    // A stencil: a ruler with a circle, triangle and square cut out of it.
    shape: ["M3 6.5h14v7H3z", "M6.5 11.25a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5z", "M10 8.5l1.4 2.75H8.6z", "M13 8.75h2.5v2.5H13z"],
    eraser: [
      "M8 16h9",
      "M3.75 11.75l7.5-7.5a1.5 1.5 0 0 1 2.1 0l2.4 2.4a1.5 1.5 0 0 1 0 2.1L9 15.5a1.5 1.5 0 0 1-1 .5H6.2a1.5 1.5 0 0 1-1-.45l-1.45-1.45a1.5 1.5 0 0 1 0-2.35z",
      "M7.5 8l4.5 4.5",
    ],
    lasso: [
      "M10 12.5c4.1 0 7-2.1 7-4.75S14.1 3 10 3 3 5.1 3 7.75c0 1.5 1 2.8 2.5 3.7",
      "M5.5 11.45c-.6 1.3.2 2.55 1.6 2.55 1.2 0 1.6-1.1.9-1.8-.8-.8-2.5-.4-2.5 1.3 0 1.6 1 2.8 2 3.5",
    ],
  } as const;
</script>

<script lang="ts">
  import type { ToolKind } from "../../settings/types";
  let { kind, size }: { kind: ToolKind; size?: number } = $props();
</script>

<svg class="vl-icon" viewBox="0 0 20 20" aria-hidden="true" style={size ? `width:${size}px;height:${size}px` : undefined}>
  {#each TOOL_ICONS[kind] as d, i (i)}<path {d} />{/each}
</svg>
