<script lang="ts">
  import { createPresetStore } from "../../pens/store";
  import type { PenPreset } from "../../pens/types";
  import PenControls from "./PenControls.svelte";
  import PresetList from "./PresetList.svelte";
  import TestStrip from "./TestStrip.svelte";

  // User pens live in localStorage until step 4 adds pens.json in the notes folder.
  const STORAGE_KEY = "pcnotes.pens";
  const SELECTED_KEY = "pcnotes.lab.selected";

  function load(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  function save(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage unavailable: changes last for this session only.
    }
  }

  const store = createPresetStore(load(STORAGE_KEY));
  // The store is a plain object; bump this to make Svelte re-read it.
  let version = $state(0);
  let selectedId = $state(store.get(load(SELECTED_KEY) ?? "")?.id ?? store.list()[0]!.id);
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
    save(STORAGE_KEY, store.serialize());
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
    font-size: 1.1rem;
    margin: 0;
  }
  header p {
    margin: 0;
    color: var(--muted);
  }
</style>
