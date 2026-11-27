<script lang="ts">
  import Icon from "./Icon.svelte";
  let {
    value,
    onchange,
    step = 0.2,
    min = 1,
    max = 6,
  }: { value: number; onchange: (v: number) => void; step?: number; min?: number; max?: number } = $props();
  const set = (n: number) => onchange(Math.round(Math.min(max, Math.max(min, n)) * 10) / 10);
</script>

<div class="vl-stepper" role="group" aria-label="Zoom">
  <button type="button" aria-label="Zoom out" title="Zoom out" disabled={value <= min} onclick={() => set(value - step)}><Icon name="minus" size={16} /></button>
  <output aria-live="polite">{value.toFixed(1)}×</output>
  <button type="button" aria-label="Zoom in" title="Zoom in" disabled={value >= max} onclick={() => set(value + step)}><Icon name="plus" size={16} /></button>
</div>
