<script lang="ts">
  // The leather tool case on the left (Strip and Whole page): the seven tools lying in a
  // pocket with their tips towards the page (the one in hand slid out), the stroke width
  // stepper and the ink palette. Sizes follow the wireframe's docked toolbar (64 px case).
  import { CASE_INKS, inkCss, inkLabel, type InkRef } from "../../ink/inks";
  import { WIDTH_MM } from "../../settings/defaults";
  import type { ToolKind, ToolSettings, WritingKind } from "../../settings/types";
  import { isWriting, SLOT_ORDER, slotWidth, TOOL_LABELS } from "../../tools/slots";
  import Icon from "../kit/Icon.svelte";
  import PenGlyph from "../kit/PenGlyph.svelte";

  interface Props {
    tools: ToolSettings;
    active: ToolKind;
    /** With a selection, the pen Apply would use (shown slid out instead). */
    applyKind: WritingKind | null;
    onpick(kind: ToolKind): void;
    onink(ink: InkRef): void;
    onwidth(mm: number): void;
    oncustomink(el: HTMLElement): void;
  }
  let { tools, active, applyKind, onpick, onink, onwidth, oncustomink }: Props = $props();

  const shown = $derived(applyKind ?? active);
  /** The tool the stepper and palette act on. */
  const target: WritingKind | "eraser" | null = $derived(isWriting(shown) ? shown : shown === "eraser" ? "eraser" : null);
  const width = $derived(target ? slotWidth(target, tools) : 0);
  const range = $derived(target ? WIDTH_MM[target] : null);
  const ink = $derived(isWriting(shown) ? tools.slots[shown].ink : null);
  /** The highlighter's own wash takes the place of plain yellow in its palette. */
  const palette: InkRef[] = $derived(shown === "highlighter" ? CASE_INKS.map((k) => (k === "yellow" ? "highlight" : k)) : [...CASE_INKS]);
  const inkFor = (k: ToolKind): InkRef | undefined => (isWriting(k) ? tools.slots[k].ink : undefined);
  const label = (k: ToolKind, i: number) => {
    const base = `${TOOL_LABELS[k]}, key ${i + 1}`;
    return isWriting(k) ? `${base} · ${tools.slots[k].mm} mm · ${inkLabel(tools.slots[k].ink)}` : base;
  };
  const step = (dir: 1 | -1) => {
    if (!target || !range) return;
    onwidth(Math.round((width + dir * range.step) * 100) / 100);
  };
  const previewW = $derived(target === "eraser" ? 6 : Math.max(1, Math.min(9, width * 3.2)));
</script>

<aside class="case" aria-label="Tools">
  <div class="stitch" aria-hidden="true"></div>
  <div class="pocket" aria-hidden="true"></div>
  <ol class="pens">
    {#each SLOT_ORDER as k, i (k)}
      <li style:top="{14 + 38 * i}px">
        <button type="button" class="pen" class:out={shown === k} aria-pressed={shown === k} aria-label={label(k, i)} title={label(k, i)} onclick={() => onpick(k)}>
          <PenGlyph kind={k} ink={inkFor(k)} orientation="right" length={144} />
        </button>
      </li>
    {/each}
  </ol>
  <div class="lip" aria-hidden="true">
    <i class="marker" style:top="{20 + 38 * Math.max(0, SLOT_ORDER.indexOf(shown))}px"></i>
  </div>

  <hr />
  <div class="stepper" role="group" aria-label="Stroke width" class:off={!target}>
    <button type="button" aria-label="Thicker" title="Thicker" disabled={!range || width >= range.max} onclick={() => step(1)}><Icon name="plus" size={11} /></button>
    <output title={target ? `${width} mm` : ""} aria-label={target ? `Width ${width} mm` : "No width"}>
      <svg viewBox="0 0 34 17" aria-hidden="true">
        {#if target === "eraser"}
          <circle cx="17" cy="8.5" r={Math.max(2, Math.min(7, width / 2.2))} fill="none" stroke="var(--ui-muted)" stroke-width="1.25" />
        {:else}
          <path d="M4 12c3-1 4-7 7.5-7s3.5 7 7 7 5-8 8.5-8c2 0 3 2 3.5 3" fill="none" stroke={ink ? inkCss(ink) : "var(--ui-muted)"} stroke-width={previewW} stroke-linecap="round" stroke-linejoin="round" />
        {/if}
      </svg>
    </output>
    <button type="button" aria-label="Thinner" title="Thinner" disabled={!range || width <= range.min} onclick={() => step(-1)}><Icon name="minus" size={11} /></button>
  </div>
  <hr />
  <div class="palette" role="radiogroup" aria-label="Ink" class:off={!isWriting(shown)}>
    {#each palette as k (k)}
      <button
        type="button"
        role="radio"
        class="swatch"
        aria-checked={ink === k}
        aria-label={inkLabel(k)}
        title={inkLabel(k)}
        disabled={!isWriting(shown)}
        onclick={() => onink(k)}
      >
        <i style:background={inkCss(k)}></i>
      </button>
    {/each}
    <button
      type="button"
      class="swatch add"
      aria-label="Custom ink…"
      title={ink && !palette.includes(ink) ? `Custom ink ${ink.toUpperCase()}` : "Custom ink…"}
      aria-haspopup="dialog"
      class:custom={ink !== null && !palette.includes(ink)}
      disabled={!isWriting(shown)}
      onclick={(e) => oncustomink(e.currentTarget)}
    >
      <i style:background={ink && !palette.includes(ink) ? inkCss(ink) : undefined}><Icon name="plus" size={11} /></i>
    </button>
  </div>
</aside>

<style>
  .case {
    position: relative;
    width: 64px;
    height: 546px;
    background: var(--leather);
    border-radius: 32px;
    box-shadow: var(--shadow-leather);
    color: var(--leather-ink);
  }
  .stitch {
    position: absolute;
    inset: 4px;
    border: 1.5px dashed var(--stitch);
    border-radius: 28px;
    pointer-events: none;
  }
  .pocket {
    position: absolute;
    left: 6px;
    top: 8px;
    width: 52px;
    height: 272px;
    border-radius: 26px 26px 10px 10px;
    background: var(--case-well);
  }
  /* The pens: long enough that their ends hide under the lip; tips poke out past the case. */
  .pens {
    list-style: none;
    margin: 0;
    padding: 0;
    position: absolute;
    left: 6px;
    top: 0;
    width: 200px;
    height: 290px;
    clip-path: inset(0 -40px 0 0);
  }
  li {
    position: absolute;
    left: 0;
    height: 28px;
  }
  .pen {
    appearance: none;
    border: 0;
    background: none;
    padding: 0;
    height: 28px;
    width: 120px;
    display: flex;
    align-items: center;
    border-radius: var(--radius-sm);
    /* The tip sits a little past the case; the one in hand slides out 26 px more. */
    transform: translateX(-78px);
    transition: transform 0.2s cubic-bezier(0.2, 0.7, 0.2, 1);
  }
  .pen :global(.vl-pen) {
    flex: none;
  }
  .pen:hover {
    transform: translateX(-71px);
  }
  .pen.out {
    transform: translateX(-52px);
  }
  .pen:focus-visible {
    outline: 2px solid var(--focus-on-leather);
    outline-offset: 0;
  }
  .lip {
    position: absolute;
    left: 3px;
    top: 6px;
    width: 24px;
    height: 276px;
    border-radius: 22px 6px 6px 22px;
    background: var(--leather-raised);
    box-shadow: 2px 0 6px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }
  .lip::after {
    content: "";
    position: absolute;
    left: 19px;
    top: 8px;
    bottom: 8px;
    border-left: 1px dashed var(--stitch);
  }
  .marker {
    position: absolute;
    left: 12px;
    width: 3px;
    height: 16px;
    border-radius: 2px;
    background: var(--brass);
    transition: top 0.2s cubic-bezier(0.2, 0.7, 0.2, 1);
  }
  hr {
    position: absolute;
    left: 12px;
    width: 40px;
    margin: 0;
    border: 0;
    border-top: 1px solid rgba(0, 0, 0, 0.45);
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }
  hr:first-of-type {
    top: 290px;
  }
  hr:last-of-type {
    top: 366px;
  }
  .stepper {
    position: absolute;
    left: 12px;
    top: 298px;
    width: 40px;
    height: 60px;
    padding: 3px;
    border-radius: 12px;
    background: var(--case-well);
    display: grid;
    grid-template-rows: 17px 17px 17px;
    gap: 1.5px;
  }
  .stepper button {
    appearance: none;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--leather-raised);
    color: var(--leather-ink);
    display: grid;
    place-items: center;
    padding: 0;
  }
  .stepper button:hover:not(:disabled) {
    background: var(--stitch);
  }
  .stepper button:disabled {
    opacity: 0.4;
  }
  .stepper output {
    display: grid;
    place-items: center;
    border-radius: 4px;
    background: var(--paper);
  }
  .stepper svg {
    width: 34px;
    height: 17px;
    overflow: visible;
  }
  .off {
    opacity: 0.45;
  }
  .palette {
    position: absolute;
    left: 8px;
    top: 378px;
    display: grid;
    grid-template-columns: 22px 22px;
    gap: 4px;
  }
  .swatch {
    appearance: none;
    width: 22px;
    height: 22px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    display: grid;
    place-items: center;
    position: relative;
  }
  .swatch i {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
  }
  .swatch[aria-checked="true"]::after,
  .swatch.custom::after {
    content: "";
    position: absolute;
    inset: -4px;
    border-radius: 50%;
    border: 2px solid var(--leather-ink);
  }
  .swatch:disabled {
    cursor: default;
  }
  .add i {
    background: conic-gradient(var(--ink-oxblood), var(--ink-vermilion), var(--ink-amber), var(--ink-yellow), var(--ink-fir), var(--ink-teal), var(--ink-blue), var(--ink-violet), var(--ink-oxblood));
  }
  .add i :global(.vl-icon) {
    width: 14px;
    height: 14px;
    padding: 1.5px;
    border-radius: 50%;
    background: var(--leather);
    color: var(--leather-ink);
    stroke-width: 2.25;
  }
</style>
