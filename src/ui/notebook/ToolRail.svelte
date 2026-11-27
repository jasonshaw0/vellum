<script lang="ts" module>
  /** The case's height at 1× (the screen shrinks it to fit when the window is short). */
  export const RAIL_HEIGHT = 684;
</script>

<script lang="ts">
  // The leather tool case on the left: the seven tools lying in a pocket with their tips
  // towards the page. The tool in hand slides out over a lit band, with its width and ink on
  // the leather beside it; pressing it again opens the Pen Lab. Below: the width stepper and
  // the ink palette.
  import { CASE_INKS, inkCss, inkLabel, type InkRef } from "../../ink/inks";
  import { WIDTH_MM } from "../../settings/defaults";
  import type { ToolKind, ToolSettings, WritingKind } from "../../settings/types";
  import { isWriting, SLOT_ORDER, slotWidth, TOOL_LABELS } from "../../tools/slots";
  import Icon from "../kit/Icon.svelte";
  import ToolGlyph from "../kit/ToolGlyph.svelte";

  interface Props {
    tools: ToolSettings;
    active: ToolKind;
    /** With a selection, the pen Apply would use (shown slid out instead). */
    applyKind: WritingKind | null;
    onpick(kind: ToolKind): void;
    onink(ink: InkRef): void;
    onwidth(mm: number): void;
    oncustomink(el: HTMLElement): void;
    /** The tool in hand was pressed again: tune it. */
    onlab(kind: WritingKind): void;
  }
  let { tools, active, applyKind, onpick, onink, onwidth, oncustomink, onlab }: Props = $props();

  const ROW = 46;
  const shown = $derived(applyKind ?? active);
  const row = $derived(Math.max(0, SLOT_ORDER.indexOf(shown)));
  /** The tool the stepper and palette act on. */
  const target: WritingKind | "eraser" | null = $derived(isWriting(shown) ? shown : shown === "eraser" ? "eraser" : null);
  const width = $derived(target ? slotWidth(target, tools) : 0);
  const range = $derived(target ? WIDTH_MM[target] : null);
  const ink = $derived(isWriting(shown) ? tools.slots[shown].ink : null);
  /** The highlighter's own wash takes the place of plain yellow in its palette. */
  const palette: InkRef[] = $derived(shown === "highlighter" ? CASE_INKS.map((k) => (k === "yellow" ? "highlight" : k)) : [...CASE_INKS]);
  const custom = $derived(ink !== null && !palette.includes(ink));
  const fmt = (mm: number) => (mm >= 10 || Number.isInteger(mm) ? String(mm) : mm.toFixed(1));
  const label = (k: ToolKind, i: number) => {
    const base = `${TOOL_LABELS[k]}, key ${i + 1}`;
    return isWriting(k) ? `${base} · ${fmt(tools.slots[k].mm)} mm · ${inkLabel(tools.slots[k].ink)}` : base;
  };
  function press(k: ToolKind) {
    if (k === shown && isWriting(k)) onlab(k);
    else onpick(k);
  }
  const step = (dir: 1 | -1) => {
    if (!target || !range) return;
    onwidth(Math.round((width + dir * range.step) * 100) / 100);
  };
  const previewW = $derived(Math.max(1.2, Math.min(10, width * 3.2)));
</script>

<aside class="case" aria-label="Tools">
  <div class="stitch" aria-hidden="true"></div>
  <div class="pocket" aria-hidden="true">
    <i class="lit" style:top="{4 + ROW * row}px"></i>
  </div>
  <ol class="pens">
    {#each SLOT_ORDER as k, i (k)}
      <li style:top="{12 + ROW * i}px">
        <button
          type="button"
          class="pen"
          class:out={shown === k}
          aria-pressed={shown === k}
          aria-label={label(k, i)}
          title={shown === k && isWriting(k) ? `${label(k, i)} — press again to tune it` : label(k, i)}
          onclick={() => press(k)}
        >
          <ToolGlyph kind={k} orientation="right" length={168} />
        </button>
      </li>
    {/each}
  </ol>
  <!-- The flap over the pens' ends; the tool in hand has its width and ink stamped on it. -->
  <div class="lip" aria-hidden="true">
    {#if target}
      <span class="stamp" style:top="{10 + ROW * row}px">
        <b class="tabular">{fmt(width)}</b>
        {#if ink}<i style:background={inkCss(ink)}></i>{/if}
      </span>
    {/if}
  </div>

  <hr style:top="352px" />
  <div class="stepper" role="group" aria-label="Stroke width" class:off={!target}>
    <button type="button" aria-label="Thicker" title="Thicker" disabled={!range || width >= range.max} onclick={() => step(1)}><Icon name="plus" size={14} /></button>
    <output title={target ? `${fmt(width)} mm` : ""} aria-label={target ? `Width ${fmt(width)} mm` : "No width"}>
      <svg viewBox="0 0 46 28" aria-hidden="true">
        {#if target === "eraser"}
          <circle cx="23" cy="14" r={Math.max(2.5, Math.min(11, width / 1.6))} fill="none" stroke="var(--ui-muted)" stroke-width="1.5" />
        {:else}
          <path d="M5 19c4-1.5 5.5-10 10-10s5 10 9.5 10 6.5-11 11-11c3 0 4 3 5 4.5" fill="none" stroke={ink ? inkCss(ink) : "var(--ui-muted)"} stroke-width={previewW} stroke-linecap="round" stroke-linejoin="round" />
        {/if}
      </svg>
    </output>
    <button type="button" aria-label="Thinner" title="Thinner" disabled={!range || width <= range.min} onclick={() => step(-1)}><Icon name="minus" size={14} /></button>
  </div>
  <hr style:top="458px" />
  <div class="palette" role="radiogroup" aria-label="Ink" class:off={!isWriting(shown)}>
    {#each palette as k (k)}
      <button type="button" role="radio" class="swatch" aria-checked={ink === k} aria-label={inkLabel(k)} title={inkLabel(k)} disabled={!isWriting(shown)} onclick={() => onink(k)}>
        <i style:background={inkCss(k)}></i>
      </button>
    {/each}
    <button
      type="button"
      class="swatch add"
      class:custom
      aria-label="Custom ink…"
      title={custom && ink ? `Custom ink ${ink.toUpperCase()}` : "Custom ink…"}
      aria-haspopup="dialog"
      disabled={!isWriting(shown)}
      onclick={(e) => oncustomink(e.currentTarget)}
    >
      <i style:background={custom && ink ? inkCss(ink) : undefined}><Icon name="plus" size={12} /></i>
    </button>
  </div>
</aside>

<style>
  .case {
    position: relative;
    width: 72px;
    height: 684px;
    background: var(--leather);
    border-radius: 36px;
    box-shadow: var(--shadow-leather);
    color: var(--leather-ink);
  }
  .stitch {
    position: absolute;
    inset: 4px;
    border: 1.5px dashed var(--stitch);
    border-radius: 32px;
    pointer-events: none;
  }
  .pocket {
    position: absolute;
    left: 6px;
    top: 8px;
    width: 60px;
    height: 334px;
    border-radius: 30px 30px 10px 10px;
    background: var(--case-well);
    overflow: hidden;
  }
  /* The tool in hand sits on a lit band, edged in brass. */
  .lit {
    position: absolute;
    left: 0;
    right: 0;
    height: 42px;
    background: linear-gradient(to right, color-mix(in srgb, var(--brass) 30%, var(--leather-raised)), color-mix(in srgb, var(--brass) 45%, var(--leather-raised)));
    border-top: 2px solid var(--brass);
    border-bottom: 2px solid var(--brass);
    box-shadow: 0 0 12px color-mix(in srgb, var(--brass) 35%, transparent);
    transition: top 0.2s cubic-bezier(0.2, 0.7, 0.2, 1);
  }
  /* Long enough that their ends hide under the lip; tips poke out past the case. */
  .pens {
    list-style: none;
    margin: 0;
    padding: 0;
    position: absolute;
    left: 6px;
    top: 0;
    width: 220px;
    height: 344px;
    clip-path: inset(0 -60px 0 0);
  }
  li {
    position: absolute;
    left: 0;
    height: 34px;
  }
  .pen {
    appearance: none;
    border: 0;
    background: none;
    padding: 0;
    height: 34px;
    width: 140px;
    display: flex;
    align-items: center;
    border-radius: var(--radius-sm);
    transform: translateX(-90px);
    transition: transform 0.2s cubic-bezier(0.2, 0.7, 0.2, 1);
  }
  .pen:hover {
    transform: translateX(-82px);
  }
  .pen.out {
    transform: translateX(-60px);
  }
  .pen:focus-visible {
    outline: 2px solid var(--focus-on-leather);
    outline-offset: 0;
  }
  .lip {
    position: absolute;
    left: 3px;
    top: 6px;
    width: 28px;
    height: 338px;
    border-radius: 26px 6px 6px 26px;
    background: var(--leather-raised);
    box-shadow: 2px 0 6px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }
  .lip::after {
    content: "";
    position: absolute;
    left: 23px;
    top: 10px;
    bottom: 10px;
    border-left: 1px dashed var(--stitch);
  }
  .stamp {
    position: absolute;
    left: 2px;
    width: 21px;
    display: grid;
    justify-items: center;
    gap: 3px;
    transition: top 0.2s cubic-bezier(0.2, 0.7, 0.2, 1);
  }
  .stamp b {
    font: 600 11px/13px var(--font-ui);
    letter-spacing: -0.02em;
    color: var(--leather-ink);
  }
  .stamp i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    box-shadow: 0 0 0 1.5px var(--leather);
  }
  hr {
    position: absolute;
    left: 12px;
    width: 48px;
    margin: 0;
    border: 0;
    border-top: 1px solid rgba(0, 0, 0, 0.45);
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }
  .stepper {
    position: absolute;
    left: 10px;
    top: 362px;
    width: 52px;
    height: 86px;
    padding: 3px;
    border-radius: 14px;
    background: var(--case-well);
    display: grid;
    grid-template-rows: 24px 1fr 24px;
    gap: 2px;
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
    border-radius: 6px;
    background: var(--paper);
  }
  .stepper svg {
    width: 46px;
    height: 28px;
    overflow: visible;
  }
  .off {
    opacity: 0.45;
  }
  .palette {
    position: absolute;
    left: 9px;
    top: 470px;
    display: grid;
    grid-template-columns: 26px 26px;
    gap: 6px;
  }
  .swatch {
    appearance: none;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    display: grid;
    place-items: center;
    position: relative;
  }
  .swatch i {
    width: 26px;
    height: 26px;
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
    width: 16px;
    height: 16px;
    padding: 2px;
    border-radius: 50%;
    background: var(--leather);
    color: var(--leather-ink);
    stroke-width: 2.25;
  }
</style>
