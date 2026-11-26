<script lang="ts">
  import { untrack } from "svelte";
  import type { PresetStore } from "../../pens/store";
  import type { PenPreset } from "../../pens/types";
  import { load, save } from "../storage";
  import PenControls from "./PenControls.svelte";
  import PresetList from "./PresetList.svelte";
  import TestStrip from "./TestStrip.svelte";

  interface Props {
    /** Owned by the notebook, which also persists it. */
    store: PresetStore;
    /** Called after any change to the store. */
    onstorechange: () => void;
    onclose: () => void;
    /** Pen to show first (the notebook's active pen). */
    initialId?: string;
  }
  let { store, onstorechange, onclose, initialId }: Props = $props();

  const SELECTED_KEY = "pcnotes.lab.selected";

  // The store is a plain object; bump this to make Svelte re-read it.
  let version = $state(0);
  // Only the starting selection comes from props; after that the Lab tracks its own.
  let selectedId = $state(untrack(() => store.get(initialId ?? load(SELECTED_KEY) ?? "")?.id ?? store.list()[0]!.id));
  let livePressure: number | null = $state(null);

  const presets = $derived.by(() => {
    void version;
    return store.list();
  });
  const pen = $derived.by(() => {
    void version;
    return store.get(selectedId) ?? store.list()[0]!;
  });

  function changed() {
    version++;
    onstorechange();
  }

  function select(id: string) {
    selectedId = id;
    save(SELECTED_KEY, id);
  }

  function duplicate(id: string) {
    const src = store.get(id);
    if (!src) return;
    const copy = store.duplicate(id, `${src.name} (custom)`);
    changed();
    select(copy.id);
  }

  function remove(id: string) {
    store.remove(id);
    changed();
    select(store.list()[0]!.id);
  }

  function update(p: PenPreset) {
    store.update(p);
    changed();
  }
</script>

<div class="lab">
  <aside class="left">
    <PresetList {presets} {selectedId} onselect={select} onduplicate={duplicate} ondelete={remove} />
  </aside>
  <main>
    <header>
      <h1>Pen Lab</h1>
      <p>{pen.name}</p>
      <button class="close" onclick={onclose} title="Back to the notebook (P or Esc)">Close</button>
    </header>
    <TestStrip {pen} onpressure={(p) => (livePressure = p)} />
  </main>
  <aside class="right">
    <PenControls {pen} {livePressure} onchange={update} onduplicate={() => duplicate(pen.id)} />
  </aside>
</div>

<style>
  .lab {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr) 340px;
    height: 100vh;
    background: var(--bg);
    color: var(--ink);
  }
  aside {
    overflow-y: auto;
    background: var(--panel);
  }
  .left {
    border-right: 1px solid var(--line);
  }
  .right {
    border-left: 1px solid var(--line);
  }
  main {
    padding: 1rem 1.25rem;
    overflow-y: auto;
    min-width: 0;
  }
  header {
    display: flex;
    align-items: baseline;
    gap: 0.75rem;
    margin-bottom: 0.75rem;
  }
  h1 {
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
    margin: 0;
  }
  .close {
    margin-left: auto;
  }
  header p {
    margin: 0;
    font-size: 1rem;
    font-weight: 500;
    color: var(--ink);
  }
</style>
