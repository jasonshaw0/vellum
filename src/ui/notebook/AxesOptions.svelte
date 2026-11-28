<script lang="ts">
  // The panel beside axes on the page: their x and y ranges, and how they look. Each change
  // is one undo step; a range has to run upwards (a field typed wrong goes back as it was).
  import type { Axes, AxesStyle } from "../../doc/axes";
  import Popover, { type Anchor } from "../kit/Popover.svelte";
  import TextField from "../kit/TextField.svelte";
  import AxesStyleFields, { readNumber, showNumber } from "./AxesStyleFields.svelte";

  interface Props {
    axes: Axes;
    /** The tick intervals in use now (what "Fixed" starts from). */
    steps: { x: number; y: number };
    anchor: Anchor;
    readonly: boolean;
    /** Picked with the shape tool, the panel stays open while the pen works on the page. */
    pinned: boolean;
    onchange(patch: Partial<Axes>): void;
    onclose(): void;
  }
  let p: Props = $props();

  function setEnd(which: "x" | "y", end: 0 | 1, e: Event & { currentTarget: HTMLInputElement }) {
    const v = readNumber(e.currentTarget.value);
    const range: [number, number] = [...p.axes[which]];
    if (v !== null) range[end] = v;
    if (v === null || !(range[0] < range[1])) {
      e.currentTarget.value = showNumber(p.axes[which][end]);
      return;
    }
    p.onchange({ [which]: range });
  }
  const setStyle = (s: AxesStyle) => p.onchange(s);
</script>

<Popover anchor={p.anchor} placement="right" align="start" gap={28} label="Axes" modal={!p.pinned} closeOutside={!p.pinned} onclose={p.onclose}>
  <div class="opts">
    <header>
      <h2>Axes</h2>
      {#if p.readonly}<span class="ro">Read only</span>{/if}
    </header>
    <div class="ranges">
      {#each ["x", "y"] as const as w (w)}
        <div class="range">
          <span class="axis">{w}</span>
          <span class="label">from</span>
          <TextField class="num" value={showNumber(p.axes[w][0])} inputmode="decimal" aria-label="{w} from" disabled={p.readonly} onchange={(e) => setEnd(w, 0, e)} />
          <span class="label">to</span>
          <TextField class="num" value={showNumber(p.axes[w][1])} inputmode="decimal" aria-label="{w} to" disabled={p.readonly} onchange={(e) => setEnd(w, 1, e)} />
        </div>
      {/each}
    </div>
    <hr />
    <AxesStyleFields style={p.axes} steps={p.steps} disabled={p.readonly} onchange={setStyle} />
  </div>
</Popover>

<style>
  .opts {
    display: grid;
    gap: 14px;
    width: 272px;
    padding: 16px 18px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font: 400 20px/24px var(--font-serif);
    color: var(--ui-ink);
  }
  .ro {
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .ranges {
    display: grid;
    gap: 8px;
  }
  .range {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .axis {
    width: 14px;
    font: italic 400 17px/20px var(--font-serif);
    color: var(--ui-ink);
  }
  .label {
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .range :global(.num) {
    flex: 1 1 0;
    width: 0;
    min-width: 0;
    height: 32px;
  }
  .range :global(.num input) {
    width: 100%;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }
  hr {
    margin: 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
</style>
