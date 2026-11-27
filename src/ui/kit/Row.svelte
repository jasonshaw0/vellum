<script lang="ts">
  // A settings row: label (and hint) on the left, control on the right, hairline below.
  import type { Snippet } from "svelte";
  let {
    label,
    hint,
    children,
    stack = false,
  }: { label: string; hint?: string; children?: Snippet; stack?: boolean } = $props();
</script>

<div class="row" class:stack>
  <div class="text">
    <span class="label">{label}</span>
    {#if hint}<span class="hint">{hint}</span>{/if}
  </div>
  {#if children}<div class="control">{@render children()}</div>{/if}
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-5);
    min-height: 52px;
    padding: var(--space-2) var(--space-3);
    border-bottom: 1px solid var(--line);
  }
  .row.stack {
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-3);
    padding-block: var(--space-3);
  }
  .text {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .label {
    font: 400 15px/22px var(--font-ui);
    color: var(--ui-ink);
  }
  .hint {
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .control {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex: none;
  }
  .stack .control {
    flex-wrap: wrap;
  }
</style>
