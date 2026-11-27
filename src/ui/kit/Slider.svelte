<script lang="ts">
  // A range input in the house style: brass-to-line track, paper thumb. `format` shows the value.
  let {
    value,
    min,
    max,
    step = 1,
    onchange,
    label,
    format,
    disabled = false,
    width = 180,
  }: {
    value: number;
    min: number;
    max: number;
    step?: number;
    onchange: (v: number) => void;
    label: string;
    format?: (v: number) => string;
    disabled?: boolean;
    width?: number;
  } = $props();
  const pct = $derived(((value - min) / (max - min)) * 100);
</script>

<span class="slider" class:disabled>
  <input
    type="range"
    {min}
    {max}
    {step}
    {value}
    {disabled}
    aria-label={label}
    aria-valuetext={format?.(value)}
    style="width:{width}px;--pct:{pct}%"
    oninput={(e) => onchange(Number(e.currentTarget.value))}
  />
  {#if format}<output class="tabular">{format(value)}</output>{/if}
</span>

<style>
  .slider {
    display: inline-flex;
    align-items: center;
    gap: var(--space-3);
  }
  .disabled {
    opacity: 0.55;
  }
  input {
    appearance: none;
    height: 24px;
    margin: 0;
    background: transparent;
    cursor: pointer;
  }
  input::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: var(--radius-pill);
    background: linear-gradient(to right, var(--brass) var(--pct), var(--line) var(--pct));
  }
  input::-webkit-slider-thumb {
    appearance: none;
    width: 18px;
    height: 18px;
    margin-top: -7px;
    border-radius: var(--radius-pill);
    background: var(--paper);
    border: 1.5px solid var(--line-strong);
    box-shadow: var(--shadow-pop);
  }
  output {
    min-width: 48px;
    font-size: 13px;
    color: var(--ui-muted);
  }
</style>
