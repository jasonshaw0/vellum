<script lang="ts">
  import { inkCss } from "../../ink/inks";
  import { lookOf } from "../../pens/look";
  import type { PenPreset } from "../../pens/types";
  import Button from "../kit/Button.svelte";

  interface Props {
    presets: PenPreset[];
    selectedId: string;
    /** The pen in the tool the Lab was opened for. */
    slotId: string;
    onselect: (id: string) => void;
    onduplicate: (id: string) => void;
    ondelete: (id: string) => void;
  }
  let { presets, selectedId, slotId, onselect, onduplicate, ondelete }: Props = $props();

  // Delete needs a second press (no browser dialogs: they block pen input).
  let armedDelete: string | null = $state(null);
  const selected = $derived(presets.find((p) => p.id === selectedId));
  const builtins = $derived(presets.filter((p) => p.builtin));
  const yours = $derived(presets.filter((p) => !p.builtin));
</script>

{#snippet row(p: PenPreset)}
  <li>
    <button
      type="button"
      class:selected={p.id === selectedId}
      aria-current={p.id === selectedId ? "true" : undefined}
      onclick={() => {
        armedDelete = null;
        onselect(p.id);
      }}
    >
      <span class="swatch" style:background={inkCss(p.ink)} style:opacity={p.opacity}></span>
      <span class="name">{p.name}</span>
      {#if p.id === slotId}<span class="tag" title="In the case">●</span>{/if}
      <span class="look">{lookOf(p)}</span>
    </button>
  </li>
{/snippet}

<div class="list">
  <h3 class="section-label">Built in</h3>
  <ul>{#each builtins as p (p.id)}{@render row(p)}{/each}</ul>
  <h3 class="section-label">Yours</h3>
  {#if yours.length}
    <ul>{#each yours as p (p.id)}{@render row(p)}{/each}</ul>
  {:else}
    <p class="empty">Duplicate a pen to make your own.</p>
  {/if}
  <div class="actions">
    <Button size="sm" icon="copy" onclick={() => onduplicate(selectedId)}>Duplicate</Button>
    {#if selected && !selected.builtin}
      {#if armedDelete === selectedId}
        <Button
          size="sm"
          variant="danger"
          onclick={() => {
            armedDelete = null;
            ondelete(selectedId);
          }}>Press again to delete</Button
        >
      {:else}
        <Button size="sm" variant="quiet" icon="trash" onclick={() => (armedDelete = selectedId)}>Delete</Button>
      {/if}
    {/if}
  </div>
</div>

<style>
  .list {
    display: flex;
    flex-direction: column;
    padding: var(--space-4) var(--space-3);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 2px;
  }
  li button {
    appearance: none;
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: 36px;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--ui-ink);
    font: 400 14px/20px var(--font-ui);
    text-align: left;
  }
  li button:hover {
    background: var(--desk-raised);
  }
  li button.selected {
    background: var(--paper);
    font-weight: 500;
    box-shadow: var(--shadow-pop);
  }
  .swatch {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgba(127, 127, 127, 0.35);
    flex: none;
  }
  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tag {
    font-size: 9px;
    color: var(--oxblood);
  }
  .look {
    font: 400 11px/14px var(--font-ui);
    color: var(--ui-muted);
  }
  .empty {
    margin: 0 var(--space-3);
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-5);
    padding: 0 var(--space-2);
  }
</style>
