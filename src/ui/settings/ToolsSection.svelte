<script lang="ts">
  // The tool case, top to bottom: each tool's settings (a pen's preset, ink and width; an
  // eraser's or lasso's mode and whether it goes back to the pen after use), with buttons to
  // move, duplicate and remove it, and to add tools. Then the five width presets per kind
  // (Alt+1…5).
  import { FEEL_ORDER, FEELS, isFeel } from "../../pens/feel";
  import { AXES_STYLE, type AxesStyle } from "../../doc/axes";
  import { SHAPE_KINDS, SHAPE_LABELS, type ShapeKind } from "../../doc/shapes";
  import AxesStyleFields from "../notebook/AxesStyleFields.svelte";
  import { inkCss, inkLabel } from "../../ink/inks";
  import type { PresetStore } from "../../pens/store";
  import { MAX_TOOLS, SIZE_PRESETS, WIDTH_MM, WRITING_KINDS } from "../../settings/defaults";
  import type { ToolItem, ToolSettings } from "../../settings/types";
  import {
    addItem,
    assignPreset,
    clampWidth,
    duplicateItem,
    itemLabel,
    itemPreset,
    moveItem,
    removeItem,
    setItemFeel,
    setItemWidth,
    TOOL_KINDS,
    TOOL_LABELS,
    updateItem,
  } from "../../tools/slots";
  import Button from "../kit/Button.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import Menu, { type MenuItem } from "../kit/Menu.svelte";
  import { anchorOf, type Anchor } from "../kit/Popover.svelte";
  import SegmentedControl from "../kit/SegmentedControl.svelte";
  import StrokeControl from "../kit/StrokeControl.svelte";
  import Toggle from "../kit/Toggle.svelte";
  import ToolGlyph from "../kit/ToolGlyph.svelte";
  import type { SettingsStore } from "./store.svelte";

  let { settings, pens, pensVersion, onopenlab }: { settings: SettingsStore; pens: PresetStore; pensVersion: number; onopenlab(toolId: string): void } =
    $props();

  const tools = $derived(settings.current.tools);
  const presets = $derived.by(() => {
    void pensVersion;
    return pens.list();
  });
  const full = $derived(tools.items.length >= MAX_TOOLS);
  const newId = () => `tool-${crypto.randomUUID().slice(0, 8)}`;
  let addMenu: Anchor | null = $state(null);
  const addItems: MenuItem[] = TOOL_KINDS.map((k) => ({ label: TOOL_LABELS[k], onselect: () => edit((t) => addItem(t, k, newId())) }));

  function edit(fn: (t: ToolSettings) => ToolSettings) {
    settings.update((s) => {
      s.tools = fn($state.snapshot(s.tools) as ToolSettings);
    });
  }
  const change = (it: ToolItem) => edit((t) => updateItem(t, it.id, () => it));

  const hasShapeTool = $derived(tools.items.some((t) => t.kind === "shape"));
  function setAxes(style: AxesStyle) {
    settings.update((s) => {
      s.axes = { ...style, tick: style.tick === "auto" ? "auto" : { ...style.tick } };
    });
  }
  /** "Fixed" for new axes starts from one unit (their range starts at −5 to 5). */
  const UNIT = { x: 1, y: 1 };

  const sizeKinds = [...WRITING_KINDS, "shape", "eraser"] as const;
  function setPreset(k: (typeof sizeKinds)[number], i: number, raw: string) {
    const v = Number(raw);
    if (!Number.isFinite(v) || v <= 0) return;
    settings.update((s) => {
      s.tools.sizes[k][i] = clampWidth(k, v);
    });
  }
</script>

<div class="head">
  <h3 class="section-label">The tool case</h3>
  <Button size="sm" icon="plus" disabled={full} onclick={(e: MouseEvent) => (addMenu = anchorOf(e.currentTarget as HTMLElement))}>Add a tool</Button>
</div>
<p class="lead">Top to bottom as in the case; keys 1–9 pick the first nine. Right-click a tool in the case for the same actions.</p>

{#each tools.items as it, i (it.id)}
  <div class="slot">
    <span class="glyph" aria-hidden="true"><ToolGlyph kind={it.kind} orientation="right" length={84} /></span>
    <div class="name">
      <b>{itemLabel(tools, it)}</b>
      <span>
        {i < 9 ? `Key ${i + 1}` : "No key"}
        {#if it.kind !== "eraser" && it.kind !== "lasso"}
          · <i class="dot" style:background={inkCss(it.ink)}></i>{inkLabel(it.ink)}
        {/if}
      </span>
    </div>

    <div class="opts">
      {#if it.kind === "eraser"}
        {@const e = it}
        <SegmentedControl
          size="sm"
          label="Eraser mode"
          value={e.mode}
          options={[
            { value: "pixel", label: "Pixel" },
            { value: "stroke", label: "Stroke" },
          ]}
          onchange={(mode) => change({ ...e, mode })}
        />
        <StrokeControl
          orientation="horizontal"
          value={e.mm}
          min={WIDTH_MM.eraser.min}
          max={WIDTH_MM.eraser.max}
          step={WIDTH_MM.eraser.step}
          ink="grey"
          onchange={(mm) => edit((t) => setItemWidth(t, e.id, mm))}
        />
        <label class="back"><span>Back to pen after erasing</span><Toggle checked={e.backAfter} label="Back to the pen after erasing" onchange={(backAfter) => change({ ...e, backAfter })} /></label>
      {:else if it.kind === "lasso"}
        {@const l = it}
        <SegmentedControl
          size="sm"
          label="Lasso mode"
          value={l.mode}
          options={[
            { value: "free", label: "Freehand" },
            { value: "rect", label: "Rectangle" },
          ]}
          onchange={(mode) => change({ ...l, mode })}
        />
        <label class="back"><span>Back to pen after moving, deleting or redrawing</span><Toggle checked={l.backAfter} label="Back to the pen after moving, deleting or redrawing" onchange={(backAfter) => change({ ...l, backAfter })} /></label>
      {:else if it.kind === "shape"}
        {@const sh = it}
        <label class="kind">
          <span class="sr-only">Shape for {itemLabel(tools, sh)}</span>
          <select value={sh.shape} onchange={(ev) => change({ ...sh, shape: ev.currentTarget.value as ShapeKind })}>
            {#each SHAPE_KINDS as k (k)}<option value={k}>{SHAPE_LABELS[k]}</option>{/each}
          </select>
        </label>
        <StrokeControl
          orientation="horizontal"
          value={sh.mm}
          min={WIDTH_MM.shape.min}
          max={WIDTH_MM.shape.max}
          step={WIDTH_MM.shape.step}
          ink={sh.ink}
          onchange={(mm) => edit((t) => setItemWidth(t, sh.id, mm))}
        />
        <SegmentedControl
          size="sm"
          label="Fill"
          value={sh.fill}
          options={[
            { value: "none" as const, label: "No fill" },
            { value: "tint" as const, label: "Tint" },
          ]}
          onchange={(fill) => change({ ...sh, fill })}
        />
        <label class="back"><span>Snap</span><Toggle checked={sh.snap} label="Snap angles and to nearby ink" onchange={(snap) => change({ ...sh, snap })} /></label>
        <label class="back"><span>Back to pen after one shape</span><Toggle checked={sh.backAfter} label="Back to the pen after one shape" onchange={(backAfter) => change({ ...sh, backAfter })} /></label>
      {:else}
        {@const pen = it}
        <label class="preset">
          <span class="sr-only">Pen for {itemLabel(tools, pen)}</span>
          <select value={itemPreset(pen, pens).id} onchange={(ev) => edit((t) => assignPreset(t, pen.id, ev.currentTarget.value))}>
            {#each presets as p (p.id)}<option value={p.id}>{p.name}{p.builtin ? "" : " (yours)"}</option>{/each}
          </select>
        </label>
        <label class="feel">
          <span class="sr-only">Feel for {itemLabel(tools, pen)}</span>
          <select value={pen.feel ?? ""} onchange={(ev) => edit((t) => setItemFeel(t, pen.id, isFeel(ev.currentTarget.value) ? ev.currentTarget.value : undefined))}>
            <option value="">Pen's own feel</option>
            {#each FEEL_ORDER as f (f)}<option value={f}>{FEELS[f].label}</option>{/each}
          </select>
        </label>
        <StrokeControl
          orientation="horizontal"
          value={pen.mm}
          min={WIDTH_MM[pen.kind].min}
          max={WIDTH_MM[pen.kind].max}
          step={WIDTH_MM[pen.kind].step}
          ink={pen.ink}
          onchange={(mm) => edit((t) => setItemWidth(t, pen.id, mm))}
        />
        <Button size="sm" icon="tune" onclick={() => onopenlab(pen.id)}>Tune</Button>
      {/if}
    </div>

    <div class="acts">
      <IconButton icon="chevron-up" label="Move up" tone="bare" size={28} disabled={i === 0} onclick={() => edit((t) => moveItem(t, it.id, i - 1))} />
      <IconButton icon="chevron-down" label="Move down" tone="bare" size={28} disabled={i === tools.items.length - 1} onclick={() => edit((t) => moveItem(t, it.id, i + 1))} />
      <IconButton icon="copy" label="Duplicate" tone="bare" size={28} disabled={full} onclick={() => edit((t) => duplicateItem(t, it.id, newId()))} />
      <IconButton icon="trash" label="Remove from the case" tone="bare" size={28} disabled={tools.items.length <= 1} onclick={() => edit((t) => removeItem(t, it.id))} />
    </div>
  </div>
{/each}

<div class="head">
  <h3 class="section-label">New axes</h3>
  <Button size="sm" icon="undo" onclick={() => setAxes(AXES_STYLE)}>Reset</Button>
</div>
<p class="lead">
  How axes drawn with the shape tool start out{hasShapeTool ? "" : " (add a shape tool to the case to draw them)"}. These apply to new axes only: axes already on a page keep their own,
  changed in the panel beside them.
</p>
<div class="axes">
  <AxesStyleFields style={settings.current.axes} steps={UNIT} onchange={setAxes} />
</div>

<h3 class="section-label">Width presets</h3>
<p class="lead">Alt+1 to Alt+5 give the tool in hand one of its five widths (in mm). [ and ] step thinner and thicker. Both can be rebound in Keys.</p>
<div class="sizes" role="table" aria-label="Width presets">
  <div class="sizes-row head-row" role="row">
    <span role="columnheader"></span>
    {#each Array.from({ length: SIZE_PRESETS }, (_, i) => i) as i (i)}<span role="columnheader" class="key">Alt+{i + 1}</span>{/each}
  </div>
  {#each sizeKinds as k (k)}
    <div class="sizes-row" role="row">
      <span role="rowheader">{TOOL_LABELS[k]}</span>
      {#each tools.sizes[k] as mm, i (i)}
        <input
          role="cell"
          type="number"
          inputmode="decimal"
          min={WIDTH_MM[k].min}
          max={WIDTH_MM[k].max}
          step={WIDTH_MM[k].step}
          value={mm}
          aria-label="{TOOL_LABELS[k]} preset {i + 1} (mm)"
          onchange={(e) => setPreset(k, i, e.currentTarget.value)}
        />
      {/each}
    </div>
  {/each}
</div>

{#if addMenu}
  <Menu items={addItems} anchor={addMenu} label="Add a tool" onclose={() => (addMenu = null)} />
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .lead {
    margin: 0 0 var(--space-3);
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .slot {
    display: grid;
    grid-template-columns: 78px minmax(100px, 0.8fr) minmax(0, 2fr) auto;
    align-items: center;
    gap: var(--space-4);
    min-height: 60px;
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--line);
  }
  .glyph {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    height: 22px;
    padding: 0 4px;
    border-radius: var(--radius-pill);
    background: var(--leather);
    overflow: hidden;
  }
  .name {
    display: grid;
    min-width: 0;
  }
  .name b {
    font: 500 15px/22px var(--font-ui);
  }
  .name b,
  .name span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .name span {
    display: flex;
    align-items: center;
    gap: 6px;
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgba(127, 127, 127, 0.35);
  }
  .opts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    min-width: 0;
  }
  .preset {
    flex: 1 1 140px;
    max-width: 180px;
  }
  .feel,
  .kind {
    flex: 0 1 140px;
  }
  .axes {
    max-width: 400px;
    padding: 0 var(--space-3) var(--space-5);
  }
  .back {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .acts {
    display: flex;
    gap: 2px;
  }
  .sizes {
    display: grid;
    gap: 6px;
    padding: 0 var(--space-3);
  }
  .sizes-row {
    display: grid;
    grid-template-columns: minmax(110px, 1fr) repeat(5, 64px);
    align-items: center;
    gap: var(--space-2);
    font: 400 14px/20px var(--font-ui);
  }
  .head-row .key {
    font: 500 12px/16px var(--font-mono);
    color: var(--ui-muted);
    text-align: center;
  }
  .sizes input {
    width: 100%;
    height: 32px;
    padding: 0 6px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ui-ink);
    font: 400 14px/20px var(--font-ui);
    font-variant-numeric: tabular-nums;
    text-align: center;
  }
  .sizes input:focus {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  select {
    width: 100%;
    height: 34px;
    padding: 0 var(--space-2);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ui-ink);
    font: 400 14px/20px var(--font-ui);
  }
</style>
