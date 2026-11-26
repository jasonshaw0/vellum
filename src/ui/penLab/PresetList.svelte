<script lang="ts">
  import type { PenPreset } from "../../pens/types";

  interface Props {
    presets: PenPreset[];
    selectedId: string;
    onselect: (id: string) => void;
    onduplicate: (id: string) => void;
    ondelete: (id: string) => void;
  }
  let { presets, selectedId, onselect, onduplicate, ondelete }: Props = $props();

  // Delete needs a second click (no browser dialogs: they block pen input).
  let armedDelete: string | null = $state(null);
  const selected = $derived(presets.find((p) => p.id === selectedId));
</script>

<div class="list">
  <h2>Pens</h2>
  <ul>
    {#each presets as p (p.id)}
      <li>
        <button class:selected={p.id === selectedId} onclick={() => { armedDelete = null; onselect(p.id); }}>
          <span class="swatch" style:background={p.color} style:opacity={p.opacity}></span>
          <span class="name">{p.name}</span>
          {#if p.builtin}<span class="tag">built-in</span>{/if}
        </button>
      </li>
    {/each}
  </ul>
  <div class="actions">
    <button onclick={() => onduplicate(selectedId)}>Duplicate</button>
    {#if selected && !selected.builtin}
      {#if armedDelete === selectedId}
        <button class="danger" onclick={() => { armedDelete = null; ondelete(selectedId); }}>Click again to delete</button>
      {:else}
        <button onclick={() => (armedDelete = selectedId)}>Delete</button>
      {/if}
    {/if}
  </div>
</div>

<style>
  .list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem;
    min-height: 0;
  }
  h2 {
    font-size: 0.75rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
    margin: 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    overflow-y: auto;
  }
  li button {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.4rem 0.5rem;
    border: 0;
    border-radius: 6px;
    background: none;
    text-align: left;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  li button:hover {
    background: var(--hover);
  }
  li button.selected {
    background: var(--selected);
    box-shadow: inset 2px 0 0 var(--accent);
  }
  .swatch {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    border: 1px solid var(--line);
    flex: none;
  }
  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tag {
    font-size: 0.65rem;
    color: var(--muted);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }
  .danger {
    color: #d4584f;
    border-color: #d4584f;
  }
</style>
