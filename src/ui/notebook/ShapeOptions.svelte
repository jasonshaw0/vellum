<script lang="ts">
  // The shape tool's panel (press the tool in hand again): which shape it draws, whether a
  // box or ellipse gets a light wash of its ink, snapping, and going back to the pen after
  // one shape. With a shape picked, Fill changes that shape too.
  import { SHAPE_KINDS, SHAPE_LABELS, type ShapeFill, type ShapeKind } from "../../doc/shapes";
  import { inkCss, inkLabel } from "../../ink/inks";
  import type { ShapeItem } from "../../settings/types";
  import Icon, { type IconName } from "../kit/Icon.svelte";
  import Popover, { type Anchor } from "../kit/Popover.svelte";
  import SegmentedControl from "../kit/SegmentedControl.svelte";
  import Toggle from "../kit/Toggle.svelte";

  interface Props {
    item: ShapeItem;
    title: string;
    anchor: Anchor;
    placement: "right" | "above";
    onchange(item: ShapeItem): void;
    onclose(): void;
  }
  let p: Props = $props();
  const ICONS: Record<ShapeKind, IconName> = { line: "shape-line", arrow: "shape-arrow", rect: "shape-rect", ellipse: "shape-ellipse", axes: "shape-axes" };
  const fmt = (mm: number) => (mm >= 10 || Number.isInteger(mm) ? String(mm) : mm.toFixed(1));
  const boxy = $derived(p.item.shape === "rect" || p.item.shape === "ellipse");
</script>

<Popover anchor={p.anchor} placement={p.placement} align="center" label={p.title} onclose={p.onclose}>
  <div class="opts">
    <header>
      <h2>{p.title}</h2>
      <span class="ink"><i style:background={inkCss(p.item.ink)}></i>{inkLabel(p.item.ink)} · {fmt(p.item.mm)} mm</span>
    </header>
    <div class="kinds" role="radiogroup" aria-label="Shape">
      {#each SHAPE_KINDS as k (k)}
        <button type="button" role="radio" aria-checked={p.item.shape === k} class:on={p.item.shape === k} onclick={() => p.onchange({ ...p.item, shape: k })}>
          <Icon name={ICONS[k]} size={24} />
          <span>{SHAPE_LABELS[k]}</span>
        </button>
      {/each}
    </div>
    {#if p.item.shape === "axes"}
      <p class="hint">Drag a box for the axes, then set their ranges in the panel beside them. Corners resize the box; the ranges stay. Settings › Tools sets how new axes look.</p>
    {:else}
      <p class="hint">Drag from one end to the other. Hold Shift for a square or circle. Tap a shape to pick it; drag its handles to reshape it.</p>
    {/if}
    <hr />
    <div class="row" class:dim={!boxy}>
      <span class="label">Fill</span>
      <SegmentedControl
        size="sm"
        label="Fill"
        value={p.item.fill}
        options={[
          { value: "none" as ShapeFill, label: "None" },
          { value: "tint" as ShapeFill, label: "Tint" },
        ]}
        onchange={(fill) => p.onchange({ ...p.item, fill })}
      />
    </div>
    <div class="row">
      <span class="label">Snap angles<small>Every 15°, and to nearby ink</small></span>
      <Toggle checked={p.item.snap} label="Snap angles" onchange={(snap) => p.onchange({ ...p.item, snap })} />
    </div>
    <div class="row">
      <span class="label">Back to pen after one shape</span>
      <Toggle checked={p.item.backAfter} label="Back to pen after one shape" onchange={(backAfter) => p.onchange({ ...p.item, backAfter })} />
    </div>
  </div>
</Popover>

<style>
  .opts {
    display: grid;
    gap: 14px;
    width: 312px;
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
  .ink {
    display: flex;
    align-items: center;
    gap: 6px;
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .ink i {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }
  .kinds {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 6px;
  }
  .kinds button {
    appearance: none;
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 10px 0 8px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--paper);
    color: var(--ui-ink);
    font: 500 11px/14px var(--font-ui);
  }
  .kinds button span {
    color: var(--ui-muted);
  }
  .kinds button:hover {
    border-color: var(--line-strong);
  }
  .kinds button.on {
    border: 1.6px solid var(--oxblood);
    background: var(--oxblood-soft);
    color: var(--oxblood);
  }
  .kinds button.on span {
    color: var(--oxblood);
    font-weight: 600;
  }
  .hint {
    margin: -4px 0 0;
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  hr {
    margin: 0;
    border: 0;
    border-top: 1px solid var(--line);
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .row.dim {
    opacity: 0.5;
  }
  .label {
    display: grid;
    gap: 1px;
    font: 500 13px/17px var(--font-ui);
    color: var(--ui-ink);
  }
  .label small {
    font: 400 11.5px/15px var(--font-ui);
    color: var(--ui-muted);
    opacity: 0.85;
  }
</style>
