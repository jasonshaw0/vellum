<script lang="ts">
  // The seven slots: which pen preset gives each writing tool its feel, its ink and width
  // (also set from the case), and a way into the Pen Lab to tune it. Then the eraser and
  // lasso, and the five width presets each tool has (Alt+1…5).
  import { inkCss, inkLabel } from "../../ink/inks";
  import type { PresetStore } from "../../pens/store";
  import { SIZE_PRESETS, WIDTH_MM, WRITING_KINDS } from "../../settings/defaults";
  import type { WritingKind } from "../../settings/types";
  import { assignPreset, clampWidth, setSlotWidth, slotPreset, TOOL_LABELS } from "../../tools/slots";
  import SegmentedControl from "../kit/SegmentedControl.svelte";
  import Button from "../kit/Button.svelte";
  import ToolGlyph from "../kit/ToolGlyph.svelte";
  import Row from "../kit/Row.svelte";
  import StrokeControl from "../kit/StrokeControl.svelte";
  import type { SettingsStore } from "./store.svelte";

  let { settings, pens, pensVersion, onopenlab }: { settings: SettingsStore; pens: PresetStore; pensVersion: number; onopenlab(kind: WritingKind): void } =
    $props();

  const tools = $derived(settings.current.tools);
  const presets = $derived.by(() => {
    void pensVersion;
    return pens.list();
  });
  const width = (k: WritingKind) => tools.slots[k].mm;
  const sizeKinds = [...WRITING_KINDS, "eraser"] as const;
  function setPreset(k: WritingKind | "eraser", i: number, raw: string) {
    const v = Number(raw);
    if (!Number.isFinite(v) || v <= 0) return;
    settings.update((s) => {
      s.tools.sizes[k][i] = clampWidth(k, v);
    });
  }
</script>

<h3 class="section-label">Writing tools</h3>
{#each WRITING_KINDS as k, i (k)}
  <div class="slot">
    <span class="glyph" aria-hidden="true"><ToolGlyph kind={k} orientation="right" length={84} /></span>
    <div class="name">
      <b>{TOOL_LABELS[k]}</b>
      <span>Key {i + 1} · <i class="dot" style:background={inkCss(tools.slots[k].ink)}></i>{inkLabel(tools.slots[k].ink)}</span>
    </div>
    <label class="preset">
      <span class="sr-only">Pen for {TOOL_LABELS[k]}</span>
      <select
        value={slotPreset(k, tools, pens).id}
        onchange={(e) => {
          const id = e.currentTarget.value;
          settings.update((s) => {
            s.tools = assignPreset(s.tools, k, id);
          });
        }}
      >
        {#each presets as p (p.id)}<option value={p.id}>{p.name}{p.builtin ? "" : " (yours)"}</option>{/each}
      </select>
    </label>
    <StrokeControl
      orientation="horizontal"
      value={width(k)}
      min={WIDTH_MM[k].min}
      max={WIDTH_MM[k].max}
      step={WIDTH_MM[k].step}
      ink={tools.slots[k].ink}
      onchange={(mm) =>
        settings.update((s) => {
          s.tools = setSlotWidth(s.tools, k, mm);
        })}
    />
    <Button size="sm" icon="tune" onclick={() => onopenlab(k)}>Tune</Button>
  </div>
{/each}

<h3 class="section-label">Eraser and lasso</h3>
<Row label="Eraser" hint="Key 6. Pixel rubs out only the ink under it; Stroke removes each stroke it touches. Press it again in the case for these and Clear page.">
  <SegmentedControl
    size="sm"
    label="Eraser mode"
    value={tools.eraserMode}
    options={[
      { value: "pixel", label: "Pixel" },
      { value: "stroke", label: "Stroke" },
    ]}
    onchange={(m) =>
      settings.update((s) => {
        s.tools.eraserMode = m;
      })}
  />
</Row>
<Row label="Eraser width">
  <StrokeControl
    orientation="horizontal"
    value={tools.eraserMm}
    min={WIDTH_MM.eraser.min}
    max={WIDTH_MM.eraser.max}
    step={WIDTH_MM.eraser.step}
    ink="grey"
    onchange={(mm) =>
      settings.update((s) => {
        s.tools = setSlotWidth(s.tools, "eraser", mm);
      })}
  />
</Row>
<Row label="Lasso" hint="Key 7. Circle strokes, or drag a rectangle over them, to move, delete or redraw them with another pen (R).">
  <SegmentedControl
    size="sm"
    label="Lasso mode"
    value={tools.lassoMode}
    options={[
      { value: "free", label: "Freehand" },
      { value: "rect", label: "Rectangle" },
    ]}
    onchange={(m) =>
      settings.update((s) => {
        s.tools.lassoMode = m;
      })}
  />
</Row>

<h3 class="section-label">Width presets</h3>
<p class="lead">Alt+1 to Alt+5 give the tool in hand one of its five widths (in mm). [ and ] step thinner and thicker. Both can be rebound in Keys.</p>
<div class="sizes" role="table" aria-label="Width presets">
  <div class="sizes-row head" role="row">
    <span role="columnheader"></span>
    {#each Array.from({ length: SIZE_PRESETS }, (_, i) => i) as i (i)}<span role="columnheader" class="key">Alt+{i + 1}</span>{/each}
  </div>
  {#each sizeKinds as k (k)}
    <div class="sizes-row" role="row">
      <span role="rowheader">{k === "eraser" ? "Eraser" : TOOL_LABELS[k]}</span>
      {#each tools.sizes[k] as mm, i (i)}
        <input
          role="cell"
          type="number"
          inputmode="decimal"
          min={WIDTH_MM[k].min}
          max={WIDTH_MM[k].max}
          step={WIDTH_MM[k].step}
          value={mm}
          aria-label="{k === 'eraser' ? 'Eraser' : TOOL_LABELS[k]} preset {i + 1} (mm)"
          onchange={(e) => setPreset(k, i, e.currentTarget.value)}
        />
      {/each}
    </div>
  {/each}
</div>

<style>
  .slot {
    display: grid;
    grid-template-columns: 78px minmax(110px, 1fr) 150px auto auto;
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
  .lead {
    margin: 0 0 var(--space-3);
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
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
  .sizes-row.head .key {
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
