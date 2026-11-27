<script lang="ts">
  // The last swatch in a palette: a ring of the inks with a plus; opens the ink picker.
  import Icon from "./Icon.svelte";
  let { onclick, size }: { onclick: (e: MouseEvent) => void; size?: number } = $props();
</script>

<button
  type="button"
  class="vl-swatch custom"
  aria-label="Custom ink…"
  title="Custom ink…"
  aria-haspopup="dialog"
  {onclick}
  style={size ? `width:${size}px;height:${size}px` : undefined}
>
  <i style={size ? `width:${size - 8}px;height:${size - 8}px` : undefined}><Icon name="plus" size={12} /></i>
</button>
