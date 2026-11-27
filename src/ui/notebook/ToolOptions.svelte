<script lang="ts">
  // The small panel that opens beside an eraser or a lasso when it is pressed while in hand:
  // how it works (pixel or whole strokes; freehand or rectangle), whether to go back to the
  // pen after using it, and, for the eraser, clearing the page.
  import type { EraserItem, LassoItem } from "../../settings/types";
  import Icon from "../kit/Icon.svelte";
  import Popover, { type Anchor } from "../kit/Popover.svelte";
  import SegmentedControl from "../kit/SegmentedControl.svelte";
  import Toggle from "../kit/Toggle.svelte";

  interface Props {
    item: EraserItem | LassoItem;
    title: string;
    anchor: Anchor;
    placement: "right" | "above";
    onchange(item: EraserItem | LassoItem): void;
    onclear(): void;
    canClear: boolean;
    onclose(): void;
  }
  let p: Props = $props();
  const backLabel = $derived(p.item.kind === "eraser" ? "Back to the pen after erasing" : "Back to the pen after moving, deleting or redrawing");
</script>

<Popover anchor={p.anchor} placement={p.placement} align="center" label={p.title} onclose={p.onclose}>
  <div class="opts">
    <span class="eyebrow">{p.title.toUpperCase()}</span>
    {#if p.item.kind === "eraser"}
      {@const e = p.item}
      <SegmentedControl
        size="sm"
        label="Eraser mode"
        value={e.mode}
        options={[
          { value: "pixel", label: "Pixel" },
          { value: "stroke", label: "Stroke" },
        ]}
        onchange={(mode) => p.onchange({ ...e, mode })}
      />
      <p class="hint">{e.mode === "pixel" ? "Rubs out only the ink under it." : "Removes each stroke it touches, whole."}</p>
    {:else}
      {@const l = p.item}
      <SegmentedControl
        size="sm"
        label="Lasso mode"
        value={l.mode}
        options={[
          { value: "free", label: "Freehand" },
          { value: "rect", label: "Rectangle" },
        ]}
        onchange={(mode) => p.onchange({ ...l, mode })}
      />
      <p class="hint">{l.mode === "free" ? "Draw round the ink to select." : "Drag a box over the ink to select."}</p>
    {/if}
    <label class="back">
      <span>{backLabel}</span>
      <Toggle checked={p.item.backAfter} label={backLabel} onchange={(backAfter) => p.onchange({ ...p.item, backAfter })} />
    </label>
    {#if p.item.kind === "eraser"}
      <button
        type="button"
        class="clear"
        disabled={!p.canClear}
        onclick={() => {
          p.onclear();
          p.onclose();
        }}
      >
        <Icon name="trash" size={16} />Clear page
      </button>
    {/if}
  </div>
</Popover>

<style>
  .opts {
    display: grid;
    gap: 8px;
    width: 224px;
    padding: 12px;
  }
  .eyebrow {
    font: 600 11px/14px var(--font-ui);
    letter-spacing: 0.14em;
    color: var(--ui-muted);
  }
  .hint {
    margin: 0;
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .back {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--line);
    font: 400 13px/17px var(--font-ui);
    color: var(--ui-ink);
  }
  .clear {
    appearance: none;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 32px;
    margin-top: 4px;
    border: 1px solid color-mix(in srgb, var(--oxblood) 35%, transparent);
    border-radius: var(--radius-sm);
    background: none;
    color: var(--oxblood);
    font: 500 13px/18px var(--font-ui);
  }
  .clear:hover:not(:disabled) {
    background: var(--oxblood-soft);
  }
  .clear:disabled {
    opacity: 0.4;
  }
</style>
