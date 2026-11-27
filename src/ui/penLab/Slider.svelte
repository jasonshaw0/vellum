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
    grid-template-columns: 108px minmax(0, 1fr) 48px;
    align-items: center;
    gap: var(--space-2);
    min-height: 32px;
    font: 400 13px/18px var(--font-ui);
  }
  .label {
    color: var(--ui-muted);
  }
  .value {
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: var(--ui-ink);
  }
  input {
    width: 100%;
    min-width: 0;
    accent-color: var(--oxblood);
  }
</style>
