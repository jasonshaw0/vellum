<script lang="ts">
  // The Pen Lab: tune how a pen behaves (smoothing, pressure, nib, ends) and try it on a
  // test strip, in the ink and width of the tool it was opened for. Built-in pens are
  // read-only; "Duplicate" makes an editable copy, and "Use for …" puts it in the tool case.
  import { untrack } from "svelte";
  import { mmToUnits } from "../../engine/constants";
  import { applyFeel, type Feel } from "../../pens/feel";
  import type { PresetStore } from "../../pens/store";
  import type { PenPreset } from "../../pens/types";
  import { PEN_DEFAULTS } from "../../settings/defaults";
  import type { PenItem } from "../../settings/types";
  import { COLORS } from "../../styles/tokens";
  import { assignPreset, copyName, isPen, itemById, itemLabel, itemPreset, setItemFeel } from "../../tools/slots";
  import Button from "../kit/Button.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import Sheet from "../kit/Sheet.svelte";
  import type { SettingsStore } from "../settings/store.svelte";
  import FeelPicker from "./FeelPicker.svelte";
  import PenControls from "./PenControls.svelte";
  import PresetList from "./PresetList.svelte";
  import TestStrip from "./TestStrip.svelte";

  interface Props {
    pens: PresetStore;
    settings: SettingsStore;
    /** The pen (tool id) the Lab was opened for: its ink and width are used on the test strip. */
    toolId: string;
    /** Called after any change to the pens (App saves them). */
    onpenschange(): void;
    onclose(): void;
  }
  let { pens, settings, toolId, onpenschange, onclose }: Props = $props();
  /** The pen in the case (the first pen if that tool has gone). */
  const slot: PenItem = $derived.by(() => {
    const t = itemById(settings.current.tools, toolId);
    return t && isPen(t) ? t : settings.current.tools.items.find(isPen)!;
  });
  const slotName = $derived(itemLabel(settings.current.tools, slot));

  let version = $state(0);
  let selectedId = $state(untrack(() => itemPreset(slot, pens).id));
  let livePressure: number | null = $state(null);

  const presets = $derived.by(() => {
    void version;
    return pens.list();
  });
  const pen = $derived.by(() => {
    void version;
    return pens.get(selectedId) ?? pens.list()[0]!;
  });
  const inSlot = $derived(slot.preset === pen.id);
  /** What the test strip writes with: this pen in the tool's ink, width and feel. */
  const testPen: PenPreset = $derived({ ...applyFeel(pen, slot.feel), ink: slot.ink, size: mmToUnits(slot.mm), engine: 2 });
  function setFeel(f: Feel | undefined) {
    settings.update((s) => {
      s.tools = setItemFeel(s.tools, slot.id, f);
    });
  }
  const theme = $derived(settings.current.appearance.theme);
  const paper = $derived(settings.current.paper);

  function changed() {
    version++;
    onpenschange();
  }
  function duplicate(id: string) {
    const src = pens.get(id);
    if (!src) return;
    const copy = pens.duplicate(id, copyName(src.name, pens.list().map((p) => p.name)));
    changed();
    selectedId = copy.id;
  }
  function remove(id: string) {
    pens.remove(id);
    // Tools using it fall back to their built-in (dropMissingPresets on load; do it now too).
    settings.update((s) => {
      for (const t of s.tools.items) {
        if (isPen(t) && t.preset === id) s.tools = assignPreset(s.tools, t.id, PEN_DEFAULTS[t.kind].preset);
      }
    });
    changed();
    selectedId = itemPreset(slot, pens).id;
  }
  function update(p: PenPreset) {
    pens.update(p);
    changed();
  }
  function use() {
    settings.update((s) => {
      s.tools = assignPreset(s.tools, slot.id, pen.id);
    });
  }
</script>

<Sheet label="Pen Lab" width={1240} height={800} {onclose}>
  <div class="lab">
    <aside class="left">
      <PresetList {presets} {selectedId} slotId={slot.preset} onselect={(id) => (selectedId = id)} onduplicate={duplicate} ondelete={remove} />
    </aside>
    <main>
      <header>
        <div>
          <h1>Pen Lab</h1>
          <p>
            {pen.name} · in {slotName}'s ink and width
            {#if inSlot}<span class="tag">In the case</span>{/if}
          </p>
        </div>
        <div class="actions">
          {#if !inSlot}<Button variant="primary" icon="check" onclick={use}>Use for {slotName}</Button>{/if}
          <IconButton icon="close" label="Close the Pen Lab (Esc)" onclick={onclose} />
        </div>
      </header>
      <TestStrip
        pen={testPen}
        {theme}
        paper={paper.paperColor === "auto" ? COLORS[theme].paper : paper.paperColor}
        rule={paper.lineColor === "auto" ? COLORS[theme].rule : paper.lineColor}
        onpressure={(v) => (livePressure = v)}
      />
    </main>
    <aside class="right">
      <FeelPicker value={slot.feel} onchange={setFeel} />
      <PenControls {pen} {livePressure} feel={slot.feel} onchange={update} onduplicate={() => duplicate(pen.id)} />
    </aside>
  </div>
</Sheet>

<style>
  .lab {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr) 340px;
    height: 100%;
    min-height: 0;
  }
  aside {
    overflow-y: auto;
    min-height: 0;
  }
  .left {
    background: var(--paper-shade);
    border-right: 1px solid var(--line);
  }
  .right {
    border-left: 1px solid var(--line);
  }
  main {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-6);
    overflow-y: auto;
    min-width: 0;
  }
  header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
  }
  h1 {
    margin: 0;
    font: 500 30px/36px var(--font-serif);
  }
  header p {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: var(--space-1) 0 0;
    font: 400 14px/20px var(--font-ui);
    color: var(--ui-muted);
  }
  .tag {
    font: 600 11px/14px var(--font-ui);
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: var(--oxblood-soft);
    color: var(--oxblood);
  }
  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
</style>
