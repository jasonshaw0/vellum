<script lang="ts" module>
  const ROW = 46;
  /** The pocket's height for `n` tools (plus the add, remove and more buttons under them). */
  const pocketHeight = (n: number) => n * ROW + 12 + 95;
  /** The case's height at 1× for `n` tools (the screen shrinks it to fit a short window). */
  export function railHeight(n: number): number {
    return 8 + pocketHeight(n) + 20 + 86 + 22 + 180 + 14;
  }
</script>

<script lang="ts">
  // The leather tool case on the left: the tools lying in a pocket with their tips towards
  // the page, as many as you like (+ adds one; the trash button puts a × on each tool to
  // take it out; right-click a tool to duplicate, move or remove it). The tool in hand slides out over a lit band; pressing it again opens the
  // Pen Lab (a pen) or its options (eraser, lasso). Below: the width stepper and the inks,
  // set into the leather.
  import { caseInks, inkCss, inkLabel, type InkRef } from "../../ink/inks";
  import { WIDTH_MM } from "../../settings/defaults";
  import type { ToolItem, ToolSettings } from "../../settings/types";
  import { activeItem, hasInk, isPen, itemById, itemLabel, itemWidth } from "../../tools/slots";
  import Icon from "../kit/Icon.svelte";
  import ToolGlyph from "../kit/ToolGlyph.svelte";

  interface Props {
    tools: ToolSettings;
    /** With a selection, the pen (id) Apply would use (shown slid out instead). */
    applyId: string | null;
    onpick(id: string): void;
    onink(ink: InkRef): void;
    onwidth(mm: number): void;
    oncustomink(el: HTMLElement): void;
    /** The pen in hand was pressed again: tune it. */
    onlab(id: string): void;
    /** The eraser or lasso in hand was pressed again: its options, beside it. */
    onoptions(id: string, el: HTMLElement): void;
    /** A tool's menu (right-click): duplicate, move, remove. */
    onmenu(id: string, el: HTMLElement): void;
    /** The add button: which tool to add. */
    onadd(el: HTMLElement): void;
    /** Removing tools: each shows a × and pressing it takes it out of the case. */
    editing: boolean;
    onedit(on: boolean): void;
    onremove(id: string): void;
    /** The ⋯ button: more things to do (space, pictures, export). */
    onmore(el: HTMLElement): void;
  }
  let { tools, applyId, onpick, onink, onwidth, oncustomink, onlab, onoptions, onmenu, onadd, editing, onedit, onremove, onmore }: Props = $props();

  const shown: ToolItem = $derived((applyId ? itemById(tools, applyId) : undefined) ?? activeItem(tools));
  const n = $derived(tools.items.length);
  const row = $derived(Math.max(0, tools.items.findIndex((t) => t.id === shown.id)));
  const width = $derived(itemWidth(shown));
  const range = $derived(shown.kind === "lasso" ? null : WIDTH_MM[shown.kind]);
  const ink = $derived(hasInk(shown) ? shown.ink : null);
  const palette: InkRef[] = $derived(caseInks(shown.kind === "highlighter"));
  const custom = $derived(ink !== null && !palette.includes(ink));
  const fmt = (mm: number) => (mm >= 10 || Number.isInteger(mm) ? String(mm) : mm.toFixed(1));
  const label = (t: ToolItem, i: number) => {
    const base = `${itemLabel(tools, t)}${i < 9 ? `, key ${i + 1}` : ""}`;
    return hasInk(t) ? `${base} · ${fmt(t.mm)} mm · ${inkLabel(t.ink)}` : base;
  };
  function press(t: ToolItem, el: HTMLElement) {
    if (editing) {
      if (n > 1) onremove(t.id);
    } else if (t.id !== shown.id) onpick(t.id);
    else if (isPen(t)) onlab(t.id);
    else onoptions(t.id, el);
  }
  const step = (dir: 1 | -1) => {
    if (width === null || !range) return;
    onwidth(Math.round((width + dir * range.step) * 100) / 100);
  };

  // Where the parts below the pocket sit.
  const pocketH = $derived(pocketHeight(n));
  const stepTop = $derived(8 + pocketH + 20);
  const paletteTop = $derived(stepTop + 86 + 22);
</script>

<aside class="case" aria-label="Tools" style:height="{railHeight(n)}px">
  <div class="stitch" aria-hidden="true"></div>
  <div class="pocket" aria-hidden="true" style:height="{pocketH}px">
    <i class="lit" style:top="{4 + ROW * row}px"></i>
  </div>
  <ol class="pens" style:height="{pocketH + 10}px">
    {#each tools.items as t, i (t.id)}
      <li style:top="{12 + ROW * i}px" class:editing>
        <button
          type="button"
          class="pen"
          class:out={!editing && shown.id === t.id}
          aria-pressed={editing ? undefined : shown.id === t.id}
          aria-label={editing ? `Remove ${itemLabel(tools, t)}` : label(t, i)}
          disabled={editing && n <= 1}
          title={editing
            ? n > 1
              ? `Remove ${itemLabel(tools, t)} from the case`
              : "The case keeps at least one tool"
            : shown.id === t.id
              ? `${label(t, i)} — press again for ${isPen(t) ? "the Pen Lab" : "its options"} · right-click for more`
              : `${label(t, i)} · right-click for more`}
          onclick={(e) => press(t, e.currentTarget)}
          oncontextmenu={(e) => {
            e.preventDefault();
            onmenu(t.id, e.currentTarget);
          }}
        >
          <ToolGlyph kind={t.kind} orientation="right" length={168} />
        </button>
        {#if editing && n > 1}<span class="x" aria-hidden="true"><Icon name="close" size={10} /></span>{/if}
      </li>
    {/each}
  </ol>
  <!-- The flap over the pens' ends. -->
  <div class="lip" aria-hidden="true" style:height="{pocketH + 4}px"></div>
  <button type="button" class="add" style:top="{12 + ROW * n}px" aria-label="Add a tool" title="Add a tool" aria-haspopup="menu" disabled={editing} onclick={(e) => onadd(e.currentTarget)}>
    <Icon name="plus" size={14} />
  </button>
  <button
    type="button"
    class="add edit"
    class:on={editing}
    style:top="{12 + ROW * n + 31}px"
    aria-pressed={editing}
    aria-label={editing ? "Done removing tools" : "Remove tools"}
    title={editing ? "Done (Esc)" : "Remove tools"}
    onclick={() => onedit(!editing)}
  >
    <Icon name={editing ? "check" : "trash"} size={13} />
  </button>
  <button type="button" class="add more" style:top="{12 + ROW * n + 62}px" aria-label="More" title="More" aria-haspopup="menu" disabled={editing} onclick={(e) => onmore(e.currentTarget)}>
    <Icon name="more" size={14} />
  </button>

  <hr style:top="{stepTop - 10}px" />
  <div class="stepper" role="group" aria-label="Stroke width" class:off={width === null} style:top="{stepTop}px">
    <button type="button" aria-label="Thicker" title="Thicker" disabled={!range || width === null || width >= range.max} onclick={() => step(1)}><Icon name="plus" size={14} /></button>
    <output aria-label={width !== null ? `Width ${fmt(width)} millimetres` : "No width"}>
      {#if width !== null}<b>{fmt(width)}</b>{:else}<b class="none">–</b>{/if}
    </output>
    <button type="button" aria-label="Thinner" title="Thinner" disabled={!range || width === null || width <= range.min} onclick={() => step(-1)}><Icon name="minus" size={14} /></button>
  </div>
  <hr style:top="{paletteTop - 12}px" />
  <div class="palette" role="radiogroup" aria-label="Ink" class:off={!ink} style:top="{paletteTop}px">
    {#each palette as k (k)}
      <button type="button" role="radio" class="swatch" aria-checked={ink === k} aria-label={inkLabel(k)} title={inkLabel(k)} disabled={!ink} onclick={() => onink(k)}>
        <i style:--ink={inkCss(k)}></i>
      </button>
    {/each}
    <button
      type="button"
      class="swatch add-ink"
      class:custom
      aria-checked={custom}
      role="radio"
      aria-label="Custom ink…"
      title={custom && ink ? `Custom ink ${ink.toUpperCase()}` : "Custom ink…"}
      disabled={!ink}
      onclick={(e) => oncustomink(e.currentTarget)}
    >
      {#if custom && ink}<i style:--ink={inkCss(ink)}></i>{:else}<i class="blank"><Icon name="plus" size={12} /></i>{/if}
    </button>
  </div>
</aside>

<style>
  .case {
    position: relative;
    width: 72px;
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
  /* Adding a tool: a small stitched button at the foot of the pocket. */
  .add {
    position: absolute;
    left: 34px;
    width: 26px;
    height: 26px;
    padding: 0;
    display: grid;
    place-items: center;
    border: 1px dashed var(--stitch);
    border-radius: 50%;
    background: none;
    color: var(--leather-muted);
  }
  .add:hover:not(:disabled) {
    color: var(--leather-ink);
    border-style: solid;
    background: var(--leather-raised);
  }
  .add:disabled {
    opacity: 0.35;
  }
  .edit.on {
    border: 1px solid var(--oxblood);
    background: var(--oxblood);
    color: var(--paper);
  }
  .edit.on:hover {
    background: var(--oxblood);
    color: var(--paper);
  }
  /* Removing: each tool wobbles a little and wears a ×. */
  li.editing .pen:not(:disabled) {
    animation: jiggle 0.5s ease-in-out infinite alternate;
  }
  li.editing:nth-child(2n) .pen {
    animation-delay: -0.25s;
  }
  @keyframes jiggle {
    from {
      rotate: -0.8deg;
    }
    to {
      rotate: 0.8deg;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    li.editing .pen:not(:disabled) {
      animation: none;
    }
  }
  .x {
    position: absolute;
    /* Just past the flap, on the tool's visible end. */
    left: 30px;
    top: 50%;
    width: 18px;
    height: 18px;
    margin-top: -9px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: var(--oxblood);
    color: var(--paper);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
    pointer-events: none;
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
  /* The width, handwritten on the leather. */
  .stepper output {
    display: grid;
    place-items: center;
    color: var(--leather-ink);
  }
  .stepper output b {
    font: 600 24px/24px var(--font-hand);
    font-variant-numeric: lining-nums;
  }
  .stepper output .none {
    color: var(--leather-muted);
  }
  .off {
    opacity: 0.45;
  }
  /* The inks: beads of colour set into a well in the leather, like the stepper. */
  .palette {
    position: absolute;
    left: 10px;
    width: 52px;
    height: 180px;
    padding: 8px 0;
    border-radius: 14px;
    background: var(--case-well);
    box-shadow: inset 0 2px 5px rgba(0, 0, 0, 0.45);
    display: grid;
    grid-auto-rows: 28px;
    justify-items: center;
    align-content: center;
    gap: 6px;
  }
  .swatch {
    appearance: none;
    width: 28px;
    height: 28px;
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
    background: radial-gradient(circle at 35% 30%, color-mix(in srgb, white 30%, var(--ink)) 0, var(--ink) 45%, color-mix(in srgb, black 25%, var(--ink)) 100%);
    box-shadow:
      0 1px 0 rgba(255, 255, 255, 0.08),
      0 2px 3px rgba(0, 0, 0, 0.5);
    transition: transform 0.15s ease;
  }
  .swatch:hover:not(:disabled) i {
    transform: scale(1.08);
  }
  .swatch[aria-checked="true"]::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: 50%;
    border: 2px solid var(--brass);
    box-shadow: 0 0 8px color-mix(in srgb, var(--brass) 45%, transparent);
  }
  .swatch:disabled {
    cursor: default;
  }
  .swatch i.blank {
    background: none;
    box-shadow: none;
    border: 1px dashed var(--stitch);
    color: var(--leather-muted);
  }
  .add-ink:hover:not(:disabled) i.blank {
    color: var(--leather-ink);
    border-style: solid;
  }
</style>
