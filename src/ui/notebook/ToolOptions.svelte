<script lang="ts">
  // The small panel that opens beside the eraser or the lasso when it is pressed while in
  // hand: how it works (pixel or whole strokes; freehand or rectangle) and, for the eraser,
  // clearing the page.
  import type { EraserMode, LassoMode } from "../../settings/types";
  import Icon from "../kit/Icon.svelte";
  import Popover, { type Anchor } from "../kit/Popover.svelte";
  import SegmentedControl from "../kit/SegmentedControl.svelte";

  type Props = { anchor: Anchor; placement: "right" | "above"; onclose(): void } & (
    | { kind: "eraser"; mode: EraserMode; onmode(m: EraserMode): void; onclear(): void; canClear: boolean }
    | { kind: "lasso"; mode: LassoMode; onmode(m: LassoMode): void }
  );
  let p: Props = $props();
</script>

<Popover anchor={p.anchor} placement={p.placement} align="center" label={p.kind === "eraser" ? "Eraser" : "Lasso"} onclose={p.onclose}>
  <div class="opts">
    <span class="eyebrow">{p.kind === "eraser" ? "ERASER" : "LASSO"}</span>
    {#if p.kind === "eraser"}
      {@const e = p}
      <SegmentedControl
        size="sm"
        label="Eraser mode"
        value={e.mode}
        options={[
          { value: "pixel", label: "Pixel" },
          { value: "stroke", label: "Stroke" },
        ]}
        onchange={(m) => e.onmode(m)}
      />
      <p class="hint">{e.mode === "pixel" ? "Rubs out only the ink under it." : "Removes each stroke it touches, whole."}</p>
      <button
        type="button"
        class="clear"
        disabled={!e.canClear}
        onclick={() => {
          e.onclear();
          e.onclose();
        }}
      >
        <Icon name="trash" size={16} />Clear page
      </button>
    {:else}
      {@const l = p}
      <SegmentedControl
        size="sm"
        label="Lasso mode"
        value={l.mode}
        options={[
          { value: "free", label: "Freehand" },
          { value: "rect", label: "Rectangle" },
        ]}
        onchange={(m) => l.onmode(m)}
      />
      <p class="hint">{l.mode === "free" ? "Draw round the ink to select." : "Drag a box over the ink to select."}</p>
    {/if}
  </div>
</Popover>

<style>
  .opts {
    display: grid;
    gap: 8px;
    width: 208px;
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
