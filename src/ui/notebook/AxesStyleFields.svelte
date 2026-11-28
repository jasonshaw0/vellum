<script lang="ts" module>
  /** A number as typed: "−2", "-2", "2,5" and "2.5" all read; anything else is null. */
  export function readNumber(text: string): number | null {
    const t = text.trim().replace("−", "-").replace(",", ".");
    if (!t) return null;
    const v = Number(t);
    return Number.isFinite(v) ? v : null;
  }
  /** A number for a field (no floating-point dust). */
  export const showNumber = (v: number) => String(Number(v.toPrecision(10)));
</script>

<script lang="ts">
  // How axes look, apart from their ranges: tick interval (auto or fixed), grid, tick marks,
  // numbers and arrowheads. Used by the axes panel on the page and by Settings (for new axes).
  import type { AxesGrid, AxesStyle } from "../../doc/axes";
  import SegmentedControl from "../kit/SegmentedControl.svelte";
  import TextField from "../kit/TextField.svelte";
  import Toggle from "../kit/Toggle.svelte";

  interface Props {
    style: AxesStyle;
    /** The intervals "Fixed" starts from (what auto picks now). */
    steps: { x: number; y: number };
    disabled?: boolean;
    onchange(style: AxesStyle): void;
  }
  let p: Props = $props();
  const set = (patch: Partial<AxesStyle>) => !p.disabled && p.onchange({ ...p.style, ...patch });
  const fixed = $derived(p.style.tick === "auto" ? null : p.style.tick);

  function setStep(which: "x" | "y", e: Event & { currentTarget: HTMLInputElement }) {
    const v = readNumber(e.currentTarget.value);
    if (!fixed || v === null || v <= 0) {
      e.currentTarget.value = fixed ? showNumber(fixed[which]) : "";
      return;
    }
    set({ tick: { ...fixed, [which]: v } });
  }
</script>

<div class="fields" class:off={p.disabled}>
  <div class="row">
    <span class="label">Ticks</span>
    <SegmentedControl
      size="sm"
      label="Tick interval"
      value={fixed ? "fixed" : "auto"}
      options={[
        { value: "auto", label: "Auto" },
        { value: "fixed", label: "Fixed" },
      ]}
      onchange={(v) => set({ tick: v === "auto" ? "auto" : { ...p.steps } })}
    />
  </div>
  {#if fixed}
    <div class="row every">
      <span class="label">Every</span>
      <span class="pair">
        <TextField class="num" value={showNumber(fixed.x)} inputmode="decimal" aria-label="Tick interval on x" disabled={p.disabled} onchange={(e) => setStep("x", e)} />
        <small>on x</small>
        <TextField class="num" value={showNumber(fixed.y)} inputmode="decimal" aria-label="Tick interval on y" disabled={p.disabled} onchange={(e) => setStep("y", e)} />
        <small>on y</small>
      </span>
    </div>
  {/if}
  <div class="row">
    <span class="label">Grid</span>
    <SegmentedControl
      size="sm"
      label="Grid lines"
      value={p.style.grid}
      options={[
        { value: "none" as AxesGrid, label: "None" },
        { value: "major" as AxesGrid, label: "Major" },
        { value: "minor" as AxesGrid, label: "Minor" },
      ]}
      onchange={(grid) => set({ grid })}
    />
  </div>
  <div class="row">
    <span class="label">Tick marks</span>
    <Toggle checked={p.style.marks} label="Tick marks" onchange={(marks) => set({ marks })} />
  </div>
  <div class="row">
    <span class="label">Numbers</span>
    <Toggle checked={p.style.numbers} label="Tick numbers" onchange={(numbers) => set({ numbers })} />
  </div>
  <div class="row">
    <span class="label">Arrowheads</span>
    <Toggle checked={p.style.arrows} label="Arrowheads" onchange={(arrows) => set({ arrows })} />
  </div>
</div>

<style>
  .fields {
    display: grid;
    gap: 10px;
  }
  .fields.off {
    opacity: 0.6;
    pointer-events: none;
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-height: 28px;
  }
  .label {
    font: 500 13px/17px var(--font-ui);
    color: var(--ui-ink);
  }
  .pair {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .pair small {
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .pair :global(.num) {
    flex: none;
    width: 64px;
    height: 30px;
  }
  .pair :global(.num input) {
    width: 100%;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
</style>
