<script lang="ts">
  // Notebook → note trail. The last item is the current note.
  import Icon from "./Icon.svelte";

  export interface Crumb {
    label: string;
    onclick?: () => void;
  }
  let { items }: { items: Crumb[] } = $props();
</script>

<nav class="vl-crumbs" aria-label="Breadcrumb">
  {#each items as it, i (i)}
    {#if i === items.length - 1}
      <span class="here" aria-current="page" title={it.label}>{it.label}</span>
    {:else}
      <button type="button" class="parent vl-focusable" onclick={it.onclick}>{it.label}</button>
      <span class="sep" aria-hidden="true"><Icon name="chevron-right" size={16} /></span>
    {/if}
  {/each}
</nav>

<style>
  .parent {
    appearance: none;
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    color: var(--ui-muted);
    white-space: nowrap;
    border-radius: var(--radius-xs);
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    flex-shrink: 2;
  }
  .parent:hover {
    color: var(--ui-ink);
  }
</style>
