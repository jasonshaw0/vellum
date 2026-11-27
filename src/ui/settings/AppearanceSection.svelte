<script lang="ts">
  // Theme, the Focus toolbar, and the size of the interface.
  import { autoScale } from "../../view/layout";
  import { LIMITS } from "../../settings/defaults";
  import Row from "../kit/Row.svelte";
  import SegmentedControl from "../kit/SegmentedControl.svelte";
  import Slider from "../kit/Slider.svelte";
  import Toggle from "../kit/Toggle.svelte";
  import type { SettingsStore } from "./store.svelte";

  let { settings }: { settings: SettingsStore } = $props();
  const a = $derived(settings.current.appearance);
  const auto = $derived(a.uiScale === "auto");
  const now = $derived(auto ? autoScale(window.innerWidth, window.innerHeight) : (a.uiScale as number));
</script>

<h3 class="section-label">Theme</h3>
<Row label="Theme" hint="In the dark theme, inks lighten so your notes stay readable.">
  <SegmentedControl
    label="Theme"
    size="sm"
    value={a.theme}
    onchange={(v) => settings.update((s) => (s.appearance.theme = v))}
    options={[
      { value: "light", label: "Light" },
      { value: "dark", label: "Dark" },
    ]}
  />
</Row>

<h3 class="section-label">Pen</h3>
<Row label="Pen cursor" hint="What marks where the pen is over the page.">
  <SegmentedControl
    label="Pen cursor"
    size="sm"
    value={a.cursor}
    onchange={(v) => settings.update((s) => (s.appearance.cursor = v))}
    options={[
      { value: "dot", label: "Dot" },
      { value: "ring", label: "Ring" },
      { value: "crosshair", label: "Crosshair" },
      { value: "none", label: "None" },
    ]}
  />
</Row>

<h3 class="section-label">Size</h3>
<Row label="Match the window" hint="Buttons and panels grow on large screens. Ink and paper are never scaled.">
  <Toggle label="Match the window" checked={auto} onchange={(v) => settings.update((s) => (s.appearance.uiScale = v ? "auto" : now))} />
</Row>
<Row label="Interface size">
  <Slider
    label="Interface size"
    value={now}
    min={LIMITS.uiScale[0]}
    max={LIMITS.uiScale[1]}
    step={0.125}
    disabled={auto}
    format={(v) => `${Math.round(v * 100)}%`}
    onchange={(v) => settings.update((s) => (s.appearance.uiScale = v))}
  />
</Row>
