<script lang="ts">
  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    disabled?: boolean;
    unit?: string;
    onchange: (v: number) => void;
  }
  let { label, value, min, max, step, disabled = false, unit = "", onchange }: Props = $props();
  const decimals = $derived(step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step))));
</script>

<label class="row">
  <span class="label">{label}</span>
  <input
    type="range"
    {min}
    {max}
    {step}
    {value}
    {disabled}
    oninput={(e) => onchange(Number((e.currentTarget as HTMLInputElement).value))}
  />
  <span class="value">{value.toFixed(decimals)}{unit}</span>
</label>

<style>
  .row {
    display: grid;
    grid-template-columns: 7.5rem 1fr 3.5rem;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.8rem;
  }
  .label {
    color: var(--muted);
  }
  .value {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  input {
    width: 100%;
    accent-color: var(--accent);
  }
</style>
