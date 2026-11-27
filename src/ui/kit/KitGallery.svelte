<script lang="ts">
  // Dev page (open the app with ?kit): every kit component in both themes, for checking
  // the port against the design system. Not reachable from the app itself.
  import { CASE_INKS } from "../../ink/inks";
  import Breadcrumb from "./Breadcrumb.svelte";
  import Button from "./Button.svelte";
  import CustomSwatch from "./CustomSwatch.svelte";
  import Icon, { ICON_PATHS, type IconName } from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";
  import InkSwatch from "./InkSwatch.svelte";
  import Keycap from "./Keycap.svelte";
  import PenGlyph, { type ToolKind } from "./PenGlyph.svelte";
  import Pill from "./Pill.svelte";
  import Row from "./Row.svelte";
  import SaveStatus from "./SaveStatus.svelte";
  import SegmentedControl from "./SegmentedControl.svelte";
  import Slider from "./Slider.svelte";
  import StrokeControl from "./StrokeControl.svelte";
  import TextField from "./TextField.svelte";
  import Toggle from "./Toggle.svelte";
  import ToolIcon from "./ToolIcon.svelte";
  import Wordmark from "./Wordmark.svelte";
  import ZoomStepper from "./ZoomStepper.svelte";

  const kinds: ToolKind[] = ["fountain", "fineliner", "brush", "pencil", "highlighter", "eraser", "lasso"];
  const inks = ["navy", "carbon", "oxblood", "grey", "yellow", "navy", "navy"] as const;
  let view = $state<"strip" | "whole" | "focus">("strip");
  let nib = $state(0.6);
  let zoom = $state(3.2);
  let on = $state(true);
  let slide = $state(40);
  let text = $state("");
  let ink = $state<(typeof CASE_INKS)[number]>("carbon");
</script>

{#each ["light", "dark"] as theme (theme)}
  <section data-theme={theme} class="theme">
    <div class="line">
      <Wordmark />
      <Breadcrumb items={[{ label: "Organic Chemistry", onclick: () => {} }, { label: "Lecture 14 · Aldol condensation" }]} />
      <SegmentedControl
        label="View"
        value={view}
        onchange={(v) => (view = v)}
        options={[
          { value: "strip", label: "Strip" },
          { value: "whole", label: "Whole page" },
          { value: "focus", label: "Focus" },
        ]}
      />
      <SaveStatus time="10:42" />
      <SaveStatus state="saving" />
      <SaveStatus state="error" error="disk is full" onretry={() => {}} />
      <IconButton icon="undo" label="Undo" />
      <IconButton icon="grid" label="Library" pressed />
      <IconButton icon="sliders" label="Settings" disabled />
    </div>
    <div class="line">
      {#each Object.keys(ICON_PATHS) as n (n)}<span title={n}><Icon name={n as IconName} /></span>{/each}
    </div>
    <div class="line">
      {#each kinds as k (k)}<ToolIcon kind={k} />{/each}
      <Keycap>1</Keycap><Keycap wide>Space</Keycap><Pill>Line 8</Pill>
      <ZoomStepper value={zoom} onchange={(v) => (zoom = v)} />
      <StrokeControl orientation="horizontal" value={nib} onchange={(v) => (nib = v)} {ink} />
      <Button>Cancel</Button><Button variant="primary" icon="check">Done</Button><Button variant="danger" icon="trash">Delete</Button><Button variant="quiet" icon="reset">Reset</Button>
    </div>
    <div class="line">
      <div class="leather">
        {#each kinds as k, i (k)}<PenGlyph kind={k} ink={inks[i]} orientation="right" length={150} />{/each}
      </div>
      <div class="leather">
        <StrokeControl value={nib} onchange={(v) => (nib = v)} {ink} />
        <div class="inks" role="radiogroup" aria-label="Ink">
          {#each CASE_INKS as k (k)}<InkSwatch ink={k} checked={ink === k} onselect={() => (ink = k)} />{/each}
          <CustomSwatch onclick={() => {}} />
        </div>
      </div>
      <div class="up">
        {#each kinds as k, i (k)}<PenGlyph kind={k} ink={inks[i]} length={140} />{/each}
      </div>
      <div class="paper">
        <Row label="Margin line" hint="A red rule down the left of each page"><Toggle checked={on} onchange={(v) => (on = v)} label="Margin line" /></Row>
        <Row label="Line spacing"><Slider value={slide} min={28} max={64} label="Line spacing" format={(v) => `${(v / 5.333).toFixed(1)} mm`} onchange={(v) => (slide = v)} /></Row>
        <Row label="Search"><TextField bind:value={text} icon="search" placeholder="Search settings" /></Row>
      </div>
    </div>
  </section>
{/each}

<style>
  .theme {
    padding: var(--space-5);
    background: var(--desk);
    color: var(--ui-ink);
    display: grid;
    gap: var(--space-4);
  }
  .line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }
  .leather {
    display: grid;
    gap: 6px;
    padding: var(--space-4);
    background: var(--leather);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-leather);
    justify-items: center;
  }
  .inks {
    display: grid;
    grid-template-columns: repeat(3, 36px);
    gap: 4px;
  }
  .up {
    display: flex;
    gap: var(--space-2);
    align-items: flex-end;
  }
  .paper {
    width: 420px;
    padding: var(--space-3);
    background: var(--paper);
    border-radius: var(--radius-lg);
  }
</style>
