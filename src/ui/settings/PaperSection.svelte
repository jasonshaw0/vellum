<script lang="ts">
  // Paper: pattern, paper and rule colours (or follow the theme), rule spacing, the margin
  // rule, the paper size new notes get, and how PDFs are laid out when imported.
  import { PAPER_SIZE_LABELS, PAPER_SIZES } from "../../doc/sheets";
  import { unitsToMm } from "../../engine/constants";
  import { LIMITS } from "../../settings/defaults";
  import { PDF_MARGIN } from "../../doc/pdfImport";
  import type { PaperPattern, PdfMargin } from "../../settings/types";
  import Button from "../kit/Button.svelte";
  import Row from "../kit/Row.svelte";
  import SegmentedControl from "../kit/SegmentedControl.svelte";
  import Slider from "../kit/Slider.svelte";
  import Toggle from "../kit/Toggle.svelte";
  import ZoomStepper from "../kit/ZoomStepper.svelte";
  import type { SettingsStore } from "./store.svelte";

  let { settings }: { settings: SettingsStore } = $props();
  const paper = $derived(settings.current.paper);
  const set = (fn: (p: typeof paper) => void) => settings.update((s) => fn(s.paper));
  const pdf = $derived(settings.current.pdf);
  const setPdf = (fn: (p: typeof pdf) => void) => settings.update((s) => fn(s.pdf));
  const MARGINS: { value: PdfMargin; label: string }[] = [
    { value: "small", label: "Small" },
    { value: "medium", label: "Medium" },
    { value: "large", label: "Large" },
  ];
  const marginHint = $derived(`About ${Math.round(unitsToMm(PDF_MARGIN[pdf.margin]))} mm of paper beside each page.`);

  const PATTERNS: { id: PaperPattern; label: string }[] = [
    { id: "blank", label: "Blank" },
    { id: "ruled", label: "Ruled" },
    { id: "grid", label: "Grid" },
    { id: "dots", label: "Dots" },
  ];
  /** "auto" first (follows the theme), then fixed papers. */
  const PAPERS = ["auto", "#ffffff", "#f6ecd6", "#eef2f6", "#e9f0e6", "#26231f"];
  const LINES = ["auto", "#c9c3b8", "#c8a978", "#a9c7b3", "#e3a9a5"];
  const mm = (u: number) => unitsToMm(u).toFixed(1);
</script>

<h3 class="section-label">Pattern</h3>
<div class="patterns" role="radiogroup" aria-label="Pattern">
  {#each PATTERNS as pt (pt.id)}
    <button type="button" role="radio" aria-checked={paper.pattern === pt.id} onclick={() => set((p) => (p.pattern = pt.id))}>
      <span class="sample {pt.id}" aria-hidden="true"></span>
      {pt.label}
    </button>
  {/each}
</div>

<h3 class="section-label">Colours</h3>
<Row label="Paper" hint="Follow the theme, or a fixed paper in both themes.">
  <div class="swatches" role="radiogroup" aria-label="Paper colour">
    {#each PAPERS as c (c)}
      <button type="button" role="radio" class="sw" class:auto={c === "auto"} aria-checked={paper.paperColor === c} title={c === "auto" ? "Follow the theme" : c} aria-label={c === "auto" ? "Follow the theme" : c} style:background={c === "auto" ? undefined : c} onclick={() => set((p) => (p.paperColor = c))}></button>
    {/each}
  </div>
</Row>
<Row label="Rules">
  <div class="swatches" role="radiogroup" aria-label="Rule colour">
    {#each LINES as c (c)}
      <button type="button" role="radio" class="sw" class:auto={c === "auto"} aria-checked={paper.lineColor === c} title={c === "auto" ? "Follow the theme" : c} aria-label={c === "auto" ? "Follow the theme" : c} style:background={c === "auto" ? undefined : c} onclick={() => set((p) => (p.lineColor = c))}></button>
    {/each}
  </div>
</Row>
<Row label="Rule strength">
  <Slider label="Rule strength" value={paper.lineStrength} min={LIMITS.lineStrength[0]} max={LIMITS.lineStrength[1]} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onchange={(v) => set((p) => (p.lineStrength = v))} />
</Row>

<h3 class="section-label">Lines</h3>
<Row label="Line spacing" hint="How big you write: wider spacing gives more room per line.">
  <div class="spacing">
    <span class="tabular">{mm(paper.pitch)} mm</span>
    <ZoomStepper value={paper.pitch / 4} min={LIMITS.pitch[0] / 4} max={LIMITS.pitch[1] / 4} step={1} onchange={(v) => set((p) => (p.pitch = Math.round(v * 4)))} />
  </div>
</Row>
{#if paper.pattern === "ruled"}
  <Row label="Margin line" hint="A red rule down the left of each lined page.">
    <Toggle label="Margin line" checked={paper.marginLine} onchange={(v) => set((p) => (p.marginLine = v))} />
  </Row>
{/if}
<Row label="Paper for new notes" hint="Notes keep the paper they were made with.">
  <SegmentedControl label="Paper size" size="sm" value={paper.size} onchange={(v) => set((p) => (p.size = v))} options={PAPER_SIZES.map((s) => ({ value: s, label: PAPER_SIZE_LABELS[s] }))} />
</Row>

<h3 class="section-label">PDF imports</h3>
<Row label="Write outside the PDF" hint="Paper beside each page to write on: right of landscape pages, below portrait ones. Applies to PDFs imported from now on.">
  <Toggle label="Write outside the PDF" checked={pdf.writeOutside} onchange={(v) => setPdf((x) => (x.writeOutside = v))} />
</Row>
{#if pdf.writeOutside}
  <Row label="Margin" hint={marginHint}>
    <SegmentedControl label="Margin" size="sm" value={pdf.margin} onchange={(v) => setPdf((x) => (x.margin = v))} options={MARGINS} />
  </Row>
{/if}
<div class="reset">
  <Button
    variant="quiet"
    icon="reset"
    size="sm"
    onclick={() => {
      settings.reset("paper");
      settings.reset("pdf");
    }}>Reset paper</Button
  >
</div>

<style>
  .patterns {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: var(--space-3);
    padding: 0 var(--space-3);
  }
  .patterns button {
    appearance: none;
    display: grid;
    gap: var(--space-2);
    justify-items: center;
    padding: 0 0 var(--space-2);
    border: 0;
    background: none;
    color: var(--ui-muted);
    font: 500 13px/18px var(--font-ui);
  }
  .patterns button[aria-checked="true"] {
    color: var(--oxblood);
  }
  .sample {
    width: 100%;
    height: 84px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background-color: var(--paper);
  }
  [aria-checked="true"] .sample {
    border: 2px solid var(--oxblood);
  }
  .sample.ruled {
    background-image: linear-gradient(to bottom, transparent 11px, var(--rule) 11px 12px);
    background-size: 100% 12px;
  }
  .sample.grid {
    background-image: linear-gradient(to bottom, transparent 11px, var(--rule) 11px 12px), linear-gradient(to right, transparent 11px, var(--rule) 11px 12px);
    background-size: 12px 12px;
  }
  .sample.dots {
    background-image: radial-gradient(circle, var(--line-strong) 1px, transparent 1.5px);
    background-size: 12px 12px;
  }
  .swatches {
    display: flex;
    gap: var(--space-2);
  }
  .sw {
    appearance: none;
    width: 30px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    box-shadow: inset 0 0 0 1px var(--line-strong);
  }
  .sw.auto {
    background: linear-gradient(135deg, #fbf8f2 50%, #23201b 50%);
  }
  .sw[aria-checked="true"] {
    box-shadow: inset 0 0 0 1px var(--line-strong), 0 0 0 2px var(--paper), 0 0 0 4px var(--oxblood);
  }
  .spacing {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font: 500 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .spacing :global(output) {
    display: none;
  }
  .spacing :global(.vl-stepper) {
    width: 76px;
    justify-content: space-between;
  }
  .reset {
    display: flex;
    justify-content: flex-end;
    padding-top: var(--space-4);
  }
  span.tabular {
    min-width: 56px;
    text-align: right;
  }
</style>
