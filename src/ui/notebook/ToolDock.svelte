<script lang="ts">
  // The floating toolbar in Focus, kept small: a grip to drag it anywhere (double-press to
  // send it home), the seven tools standing in a narrow pocket, the width stepper and the
  // current ink (which opens the palette). Folded, it is just the grip and the tool in hand.
  import { CASE_INKS, inkCss, inkLabel, type InkRef } from "../../ink/inks";
  import { WIDTH_MM } from "../../settings/defaults";
  import type { ToolKind, ToolSettings, WritingKind } from "../../settings/types";
  import { isWriting, SLOT_ORDER, slotWidth, TOOL_LABELS } from "../../tools/slots";
  import CustomSwatch from "../kit/CustomSwatch.svelte";
  import Icon from "../kit/Icon.svelte";
  import InkSwatch from "../kit/InkSwatch.svelte";
  import Popover, { anchorOf, type Anchor } from "../kit/Popover.svelte";
  import ToolGlyph from "../kit/ToolGlyph.svelte";

  interface Props {
    tools: ToolSettings;
    active: ToolKind;
    applyKind: WritingKind | null;
    folded: boolean;
    onpick(kind: ToolKind): void;
    onink(ink: InkRef): void;
    onwidth(mm: number): void;
    oncustomink(el: HTMLElement): void;
    onlab(kind: WritingKind): void;
    onoptions(kind: "eraser" | "lasso", el: HTMLElement): void;
    onfold(folded: boolean): void;
    /** Drag by the grip: the pointer's movement in screen pixels since the press. */
    ondrag(dx: number, dy: number, done: boolean): void;
    onhome(): void;
  }
  let p: Props = $props();

  const shown = $derived(p.applyKind ?? p.active);
  const target: WritingKind | "eraser" | null = $derived(isWriting(shown) ? shown : shown === "eraser" ? "eraser" : null);
  const range = $derived(target ? WIDTH_MM[target] : null);
  const width = $derived(target ? slotWidth(target, p.tools) : 0);
  const ink: InkRef | null = $derived(isWriting(shown) ? p.tools.slots[shown].ink : null);
  const palette: InkRef[] = $derived(shown === "highlighter" ? CASE_INKS.map((k) => (k === "yellow" ? "highlight" : k)) : [...CASE_INKS]);
  const fmt = (mm: number) => (mm >= 10 || Number.isInteger(mm) ? String(mm) : mm.toFixed(1));
  let inks: Anchor | null = $state(null);

  function press(k: ToolKind, el: HTMLElement) {
    if (k !== shown) p.onpick(k);
    else if (isWriting(k)) p.onlab(k);
    else p.onoptions(k, el);
  }
  const step = (dir: 1 | -1) => {
    if (!target || !range) return;
    p.onwidth(Math.round((width + dir * range.step) * 100) / 100);
  };

  let last = 0;
  function grip(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    // A second press soon after the first sends the toolbar home.
    if (e.timeStamp - last < 350) {
      last = 0;
      p.onhome();
      return;
    }
    last = e.timeStamp;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY;
    const move = (ev: PointerEvent) => p.ondrag(ev.clientX - x0, ev.clientY - y0, false);
    const up = (ev: PointerEvent) => {
      p.ondrag(ev.clientX - x0, ev.clientY - y0, true);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }
</script>

<div class="dock" class:folded={p.folded} role="toolbar" aria-label="Tools">
  <span class="grip" role="button" tabindex="0" aria-label="Move the toolbar (press twice to put it back)" title="Drag to move · press twice to put it back" onpointerdown={grip}>
    <Icon name="grip" size={16} />
  </span>

  {#if p.folded}
    <button type="button" class="one" aria-label="{TOOL_LABELS[shown]} — unfold the toolbar" title="Unfold the toolbar" onclick={() => p.onfold(false)}>
      <span class="peek"><ToolGlyph kind={shown} length={70} /></span>
      {#if ink}<i class="dot" style:background={inkCss(ink)}></i>{/if}
    </button>
  {:else}
    <div class="pocket">
      {#each SLOT_ORDER as k, i (k)}
        <button
          type="button"
          class="tool"
          aria-pressed={shown === k}
          aria-label="{TOOL_LABELS[k]} ({i + 1})"
          title={shown === k ? `${TOOL_LABELS[k]} — press again for ${isWriting(k) ? "the Pen Lab" : "its options"}` : `${TOOL_LABELS[k]} (${i + 1})`}
          onclick={(e) => press(k, e.currentTarget)}
        >
          <span class="peek"><ToolGlyph kind={k} length={70} /></span>
        </button>
      {/each}
    </div>
    <span class="sep" aria-hidden="true"></span>
    <div class="width" role="group" aria-label="Stroke width" class:off={!target}>
      <button type="button" aria-label="Thinner" title="Thinner" disabled={!range || width <= range.min} onclick={() => step(-1)}><Icon name="minus" size={13} /></button>
      <output aria-label={target ? `Width ${fmt(width)} mm` : "No width"}>{target ? fmt(width) : "–"}</output>
      <button type="button" aria-label="Thicker" title="Thicker" disabled={!range || width >= range.max} onclick={() => step(1)}><Icon name="plus" size={13} /></button>
    </div>
    <button
      type="button"
      class="ink"
      aria-label={ink ? `Ink: ${inkLabel(ink)}` : "No ink for this tool"}
      title={ink ? `Ink: ${inkLabel(ink)}` : ""}
      aria-haspopup="dialog"
      disabled={!ink}
      onclick={(e) => (inks = anchorOf(e.currentTarget))}
    >
      <i style:background={ink ? inkCss(ink) : "transparent"}></i>
    </button>
    <span class="sep" aria-hidden="true"></span>
    <button type="button" class="fold" aria-label="Fold the toolbar (T)" title="Fold the toolbar (T)" onclick={() => p.onfold(true)}>
      <Icon name="chevron-down" size={16} />
    </button>
  {/if}
</div>

{#if inks && ink}
  <Popover anchor={inks} label="Ink" placement="above" align="center" onclose={() => (inks = null)}>
    <div class="inks" role="radiogroup" aria-label="Ink">
      {#each palette as k (k)}
        <InkSwatch
          ink={k}
          surface="paper"
          checked={ink === k}
          onselect={() => {
            p.onink(k);
            inks = null;
          }}
        />
      {/each}
      <CustomSwatch
        onclick={(e) => {
          const el = e.currentTarget as HTMLElement;
          inks = null;
          p.oncustomink(el);
        }}
      />
    </div>
  </Popover>
{/if}

<style>
  .dock {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 48px;
    padding: 0 8px 0 4px;
    border-radius: var(--radius-pill);
    background: var(--leather);
    color: var(--leather-ink);
    box-shadow: var(--shadow-leather);
    white-space: nowrap;
    position: relative;
  }
  .dock::before {
    content: "";
    position: absolute;
    inset: 3px;
    border: 1px dashed var(--stitch);
    border-radius: inherit;
    pointer-events: none;
  }
  .grip {
    display: grid;
    place-items: center;
    width: 22px;
    height: 36px;
    border-radius: var(--radius-pill);
    color: var(--leather-muted);
    cursor: grab;
    touch-action: none;
  }
  .grip:active {
    cursor: grabbing;
  }
  .grip:hover {
    background: var(--leather-raised);
  }
  .pocket {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 40px;
    padding: 0 6px;
    border-radius: 12px 12px 6px 6px;
    background: var(--case-well);
    overflow: hidden;
  }
  .tool,
  .one {
    appearance: none;
    border: 0;
    background: none;
    padding: 0;
    width: 24px;
    height: 40px;
    position: relative;
    display: flex;
    justify-content: center;
    overflow: hidden;
    border-radius: 6px 6px 0 0;
  }
  /* Only the top of each tool shows above the pocket; the one in hand stands higher. */
  .peek {
    display: block;
    transform: translateY(14px);
    transition: transform 0.18s cubic-bezier(0.2, 0.7, 0.2, 1);
  }
  .tool:hover .peek {
    transform: translateY(9px);
  }
  .tool[aria-pressed="true"] .peek {
    transform: translateY(2px);
  }
  .tool[aria-pressed="true"]::after {
    content: "";
    position: absolute;
    left: 4px;
    right: 4px;
    bottom: 0;
    height: 3px;
    border-radius: 2px 2px 0 0;
    background: var(--brass);
  }
  .one {
    width: 30px;
    background: var(--case-well);
  }
  .one .peek {
    transform: translateY(2px);
  }
  .dot {
    position: absolute;
    right: 2px;
    bottom: 3px;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    box-shadow: 0 0 0 1.5px var(--leather);
  }
  .sep {
    width: 1px;
    height: 26px;
    border-left: 1px dashed var(--stitch);
  }
  .width {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .width button,
  .fold {
    appearance: none;
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--leather-raised);
    color: var(--leather-ink);
  }
  .width button:hover:not(:disabled),
  .fold:hover {
    background: var(--stitch);
  }
  .width button:disabled {
    opacity: 0.4;
  }
  output {
    min-width: 30px;
    text-align: center;
    font: 600 20px/20px var(--font-hand);
  }
  .ink {
    appearance: none;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    box-shadow: inset 0 0 0 2px var(--leather-ink);
  }
  .ink i {
    width: 22px;
    height: 22px;
    border-radius: 50%;
  }
  .off,
  .ink:disabled {
    opacity: 0.4;
  }
  .inks {
    display: grid;
    grid-template-columns: repeat(6, 36px);
    gap: 4px;
    padding: var(--space-3);
  }
</style>
