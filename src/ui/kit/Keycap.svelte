<script lang="ts">
  import type { Snippet } from "svelte";
  let { tone = "desk", wide = false, children }: { tone?: "desk" | "leather"; wide?: boolean; children: Snippet } = $props();
</script>

<kbd class="vl-key" class:on-leather={tone === "leather"} class:wide>{@render children()}</kbd>
