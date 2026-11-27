<script lang="ts">
  // One ink choice: a 28px disc, ringed when selected. Use inside role="radiogroup".
  import { inkCss, inkLabel, type InkRef } from "../../ink/inks";
  let {
    ink,
    checked = false,
    onselect,
    surface = "leather",
    size,
  }: { ink: InkRef; checked?: boolean; onselect: () => void; surface?: "leather" | "paper"; size?: number } = $props();
</script>

<button
  type="button"
  role="radio"
  class="vl-swatch"
  class:on-paper={surface === "paper"}
  aria-checked={checked}
  aria-label={inkLabel(ink)}
  title={inkLabel(ink)}
  onclick={onselect}
  style={size ? `width:${size}px;height:${size}px` : undefined}
>
  <i style="background:{inkCss(ink)};{size ? `width:${size - 8}px;height:${size - 8}px` : ''}"></i>
</button>
