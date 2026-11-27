<script lang="ts">
  // Stroke width as − / live preview / +, drawn in the current ink at the current width.
  import { inkCss, type InkRef } from "../../ink/inks";
  import Icon from "./Icon.svelte";

  let {
    value,
    onchange,
    ink = "navy",
    step = 0.2,
    min = 0.2,
    max = 3,
    orientation = "vertical",
    unit = "mm",
  }: {
    value: number;
    onchange: (mm: number) => void;
    ink?: InkRef;
    step?: number;
    min?: number;
    max?: number;
    orientation?: "vertical" | "horizontal";
    unit?: string;
  } = $props();

  const set = (n: number) => onchange(Math.round(Math.min(max, Math.max(min, n)) * 10) / 10);
  const label = $derived(`${value.toFixed(1)} ${unit}`);
  const width = $derived(Math.max(1, Math.min(9, value * 4)));
</script>

{#snippet inc()}
  <button type="button" aria-label="Thicker" title="Thicker" disabled={value >= max} onclick={() => set(value + step)}><Icon name="plus" size={14} /></button>
{/snippet}
{#snippet dec()}
  <button type="button" aria-label="Thinner" title="Thinner" disabled={value <= min} onclick={() => set(value - step)}><Icon name="minus" size={14} /></button>
{/snippet}

<div class="vl-strokectl" class:col={orientation === "vertical"} class:row={orientation === "horizontal"} role="group" aria-label="Stroke width">
  {#if orientation === "horizontal"}{@render dec()}{:else}{@render inc()}{/if}
  <output title={label} aria-label="Stroke width {label}">
    <span class="vl-stroke-tile" aria-hidden="true">
      <svg viewBox="0 0 48 28">
        <path d="M5 20c4-1 6-12 11-12s5 12 10 12 7-14 12-14c3 0 4 3 5 5" fill="none" stroke={inkCss(ink)} stroke-width={width} stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </span>
  </output>
  {#if orientation === "horizontal"}{@render inc()}{:else}{@render dec()}{/if}
</div>
