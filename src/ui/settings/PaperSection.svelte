<script lang="ts">
  import { LIMITS } from "../../settings/defaults";
  import type { PaperPattern } from "../../settings/types";
  import type { PreparedStroke } from "../../render/prepared";
  import type { ViewTransform } from "../../view/mapper";
  import PageView from "../notebook/PageView.svelte";
  import Slider from "../penLab/Slider.svelte";
  import Segmented from "./controls/Segmented.svelte";
  import Swatches from "./controls/Swatches.svelte";
  import type { SettingsStore } from "./store.svelte";

  interface Props {
    settings: SettingsStore;
  }
  let { settings }: Props = $props();

  const paper = $derived(settings.current.paper);

  const PATTERNS = [
    { value: "blank", label: "Blank" },
    { value: "ruled", label: "Ruled" },
    { value: "grid", label: "Grid" },
    { value: "dots", label: "Dots" },
  ];
  const PAPER_COLORS = ["#fffdf7", "#fbf6e9", "#eef3f7", "#2a2c31"];
  const LINE_COLORS = ["#b9c7dd", "#d9d4c7", "#cfe3cf", "#4a505c"];
  const MARGIN = [
    { value: "off", label: "Off" },
    { value: "left", label: "Left" },
  ];

  // The preview shows the top-left corner of the page at a fixed scale, so a wider
  // line spacing shows as bigger writing lines.
  const NO_STROKES: PreparedStroke[] = [];
  const PREVIEW = { w: 300, h: 360, scale: 0.6 };
  const previewView: ViewTransform = {
    rect: { x: 0, y: 0, w: PREVIEW.w, h: PREVIEW.h },
    origin: { x: 0, y: 0 },
    scale: PREVIEW.scale,
  };

  function set(fn: (p: typeof paper) => void) {
    settings.update((s) => fn(s.paper));
  }
</script>

<div class="paper">
  <div class="rows">
    <div class="set-head">
      <h2>Paper</h2>
      <button type="button" class="set-reset" onclick={() => settings.reset("paper")}>Reset paper</button>
    </div>

    <div class="set-row">
      <span class="set-label">Pattern</span>
      <Segmented label="Pattern" options={PATTERNS} value={paper.pattern} onchange={(v) => set((p) => (p.pattern = v as PaperPattern))} />
    </div>
    <div class="set-row">
      <span class="set-label">Paper colour</span>
      <Swatches label="Paper colour" colors={PAPER_COLORS} value={paper.paperColor} onchange={(c) => set((p) => (p.paperColor = c))} />
    </div>
    <div class="set-row">
      <span class="set-label">Line colour</span>
      <Swatches label="Line colour" colors={LINE_COLORS} value={paper.lineColor} onchange={(c) => set((p) => (p.lineColor = c))} />
    </div>
    <div class="set-row">
      <span class="set-label">Line strength</span>
      <div class="set-slider">
        <Slider
          label="Line strength"
          value={Math.round(paper.lineStrength * 100)}
          min={Math.round(LIMITS.lineStrength[0] * 100)}
          max={Math.round(LIMITS.lineStrength[1] * 100)}
          step={5}
          unit="%"
          onchange={(v) => set((p) => (p.lineStrength = v / 100))}
        />
      </div>
    </div>
    <div class="set-row">
      <span class="set-label">Line spacing <span class="set-hint">· how big you write</span></span>
      <div class="set-slider">
        <Slider
          label="Line spacing"
          value={paper.spacing}
          min={LIMITS.spacing[0]}
          max={LIMITS.spacing[1]}
          step={2}
          onchange={(v) => set((p) => (p.spacing = v))}
        />
      </div>
    </div>
    <div class="set-row">
      <span class="set-label">Margin line</span>
      <Segmented label="Margin line" options={MARGIN} value={paper.marginLine ? "left" : "off"} onchange={(v) => set((p) => (p.marginLine = v === "left"))} />
    </div>
    <p class="set-note">Grid and dot spacing follow the line spacing. Changing it does not move ink already on the page.</p>
  </div>

  <figure class="preview">
    <div class="sheet" style:width="{PREVIEW.w}px" style:height="{PREVIEW.h}px">
      <PageView prepared={NO_STROKES} version={0} view={previewView} {paper} />
    </div>
    <figcaption>Live preview</figcaption>
  </figure>
</div>

<style>
  .paper {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 32px;
    align-items: start;
  }
  .preview {
    margin: 0;
    padding-top: 46px;
  }
  .sheet {
    position: relative;
    overflow: hidden;
    border-radius: 8px;
    box-shadow: 0 0 0 1px var(--line), 0 6px 18px rgba(0, 0, 0, 0.25);
  }
  figcaption {
    margin-top: 8px;
    font-size: 0.78rem;
    color: var(--muted);
  }
  @media (max-width: 860px) {
    .paper {
      grid-template-columns: minmax(0, 1fr);
    }
    .preview {
      padding-top: 0;
    }
  }
</style>
