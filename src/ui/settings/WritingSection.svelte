<script lang="ts">
  // The writing strip: magnification, height, and when it moves along on its own.
  import { LIMITS } from "../../settings/defaults";
  import Button from "../kit/Button.svelte";
  import Row from "../kit/Row.svelte";
  import Slider from "../kit/Slider.svelte";
  import Toggle from "../kit/Toggle.svelte";
  import type { SettingsStore } from "./store.svelte";

  let { settings }: { settings: SettingsStore } = $props();
  const w = $derived(settings.current.writing);
  const set = (fn: (x: typeof w) => void) => settings.update((s) => fn(s.writing));
  const pct = (v: number) => `${Math.round(v * 100)}%`;
</script>

<h3 class="section-label">The strip</h3>
<Row label="Lines in view" hint="Fewer lines magnify more. Q and E change it while writing.">
  <Slider label="Lines in view" value={w.stripLines} min={LIMITS.stripLines[0]} max={LIMITS.stripLines[1]} step={0.1} format={(v) => v.toFixed(1)} onchange={(v) => set((x) => (x.stripLines = v))} />
</Row>
<Row label="Strip height" hint="Share of the window the strip takes.">
  <Slider label="Strip height" value={w.stripHeight} min={LIMITS.stripHeight[0]} max={LIMITS.stripHeight[1]} step={0.01} format={pct} onchange={(v) => set((x) => (x.stripHeight = v))} />
</Row>
<Row label="Midline guide" hint="A dashed line across the strip at the height of small letters.">
  <Toggle label="Midline guide" checked={w.stripGuide} onchange={(v) => set((x) => (x.stripGuide = v))} />
</Row>

<h3 class="section-label">Moving along</h3>
<Row label="Advance when the pen lifts near the end" hint="Lift in the shaded zone at the right of the strip to move on.">
  <Toggle label="Advance on lift" checked={w.advanceOnLift} onchange={(v) => set((x) => (x.advanceOnLift = v))} />
</Row>
<Row label="Advance zone" hint="Width of that zone.">
  <Slider label="Advance zone" value={w.advanceZone} min={LIMITS.advanceZone[0]} max={LIMITS.advanceZone[1]} step={0.01} format={pct} disabled={!w.advanceOnLift} onchange={(v) => set((x) => (x.advanceZone = v))} />
</Row>
<Row label="Advance step" hint="How far each advance moves, as a share of the strip.">
  <Slider label="Advance step" value={w.advanceStep} min={LIMITS.advanceStep[0]} max={LIMITS.advanceStep[1]} step={0.05} format={pct} onchange={(v) => set((x) => (x.advanceStep = v))} />
</Row>
<div class="reset">
  <Button variant="quiet" icon="reset" size="sm" onclick={() => settings.reset("writing")}>Reset writing</Button>
</div>

<style>
  .reset {
    display: flex;
    justify-content: flex-end;
    padding-top: var(--space-4);
  }
</style>
