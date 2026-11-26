<script lang="ts">
  import { LIMITS } from "../../settings/defaults";
  import type { WritingSettings } from "../../settings/types";
  import Slider from "../penLab/Slider.svelte";
  import Toggle from "./controls/Toggle.svelte";
  import type { SettingsStore } from "./store.svelte";

  interface Props {
    settings: SettingsStore;
  }
  let { settings }: Props = $props();

  const writing = $derived(settings.current.writing);
  const pct = (n: number) => Math.round(n * 100);

  function set(fn: (w: WritingSettings) => void) {
    settings.update((s) => fn(s.writing));
  }
</script>

<div class="set-head">
  <h2>Writing</h2>
  <button type="button" class="set-reset" onclick={() => settings.reset("writing")}>Reset writing</button>
</div>

<div class="set-row">
  <span class="set-label">Lines in the strip <span class="set-hint">· starting zoom for each day</span></span>
  <div class="set-slider">
    <Slider
      label="Lines in the strip"
      value={writing.stripLines}
      min={LIMITS.stripLines[0]}
      max={LIMITS.stripLines[1]}
      step={0.1}
      onchange={(v) => set((w) => (w.stripLines = v))}
    />
  </div>
</div>
<div class="set-row">
  <span class="set-label">Strip height <span class="set-hint">· of the window</span></span>
  <div class="set-slider">
    <Slider
      label="Strip height"
      value={pct(writing.stripHeight)}
      min={pct(LIMITS.stripHeight[0])}
      max={pct(LIMITS.stripHeight[1])}
      step={1}
      unit="%"
      onchange={(v) => set((w) => (w.stripHeight = v / 100))}
    />
  </div>
</div>
<div class="set-row">
  <span class="set-label">Advance zone <span class="set-hint">· right end of the strip</span></span>
  <div class="set-slider">
    <Slider
      label="Advance zone"
      value={pct(writing.advanceZone)}
      min={pct(LIMITS.advanceZone[0])}
      max={pct(LIMITS.advanceZone[1])}
      step={5}
      unit="%"
      onchange={(v) => set((w) => (w.advanceZone = v / 100))}
    />
  </div>
</div>
<div class="set-row">
  <span class="set-label">Advance step <span class="set-hint">· of the strip's width</span></span>
  <div class="set-slider">
    <Slider
      label="Advance step"
      value={pct(writing.advanceStep)}
      min={pct(LIMITS.advanceStep[0])}
      max={pct(LIMITS.advanceStep[1])}
      step={5}
      unit="%"
      onchange={(v) => set((w) => (w.advanceStep = v / 100))}
    />
  </div>
</div>
<div class="set-row">
  <span class="set-label">Advance on lift <span class="set-hint">· when the pen lifts in the zone</span></span>
  <Toggle label="Advance on lift" value={writing.advanceOnLift} onchange={(v) => set((w) => (w.advanceOnLift = v))} />
</div>
<p class="set-note">Lines in the strip sets how much each new day's strip shows; zoom in and out while writing as usual.</p>
