<script lang="ts">
  import { LIMITS } from "../../settings/defaults";
  import type { AppearanceSettings } from "../../settings/types";
  import Slider from "../penLab/Slider.svelte";
  import Segmented from "./controls/Segmented.svelte";
  import Toggle from "./controls/Toggle.svelte";
  import type { SettingsStore } from "./store.svelte";

  interface Props {
    settings: SettingsStore;
  }
  let { settings }: Props = $props();

  const appearance = $derived(settings.current.appearance);
  const THEMES = [
    { value: "dark", label: "Dark" },
    { value: "light", label: "Light" },
  ];

  function set(fn: (a: AppearanceSettings) => void) {
    settings.update((s) => fn(s.appearance));
  }
</script>

<div class="set-head">
  <h2>Appearance</h2>
  <button type="button" class="set-reset" onclick={() => settings.reset("appearance")}>Reset appearance</button>
</div>

<div class="set-row">
  <span class="set-label">Theme <span class="set-hint">· around the page</span></span>
  <Segmented label="Theme" options={THEMES} value={appearance.theme} onchange={(v) => set((a) => (a.theme = v === "light" ? "light" : "dark"))} />
</div>
<div class="set-row">
  <span class="set-label">Tuck tools away after</span>
  <div class="set-slider">
    <Slider
      label="Tuck tools away after"
      value={appearance.tuckDelayMs / 1000}
      min={LIMITS.tuckDelayMs[0] / 1000}
      max={LIMITS.tuckDelayMs[1] / 1000}
      step={0.1}
      unit=" s"
      onchange={(v) => set((a) => (a.tuckDelayMs = Math.round(v * 1000)))}
    />
  </div>
</div>
<div class="set-row">
  <span class="set-label">Show page title and status</span>
  <Toggle label="Show page title and status" value={appearance.showStatus} onchange={(v) => set((a) => (a.showStatus = v))} />
</div>
<p class="set-note">The “Not saved” warning always shows, whatever this says.</p>
