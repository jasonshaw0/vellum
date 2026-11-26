<script lang="ts">
  interface Props {
    options: { value: string; label: string }[];
    value: string;
    onchange(v: string): void;
    /** Names the group for screen readers (the row's label). */
    label?: string;
  }
  let { options, value, onchange, label }: Props = $props();
</script>

<div class="seg" role="radiogroup" aria-label={label}>
  {#each options as o (o.value)}
    <button type="button" role="radio" aria-checked={o.value === value} class:on={o.value === value} onclick={() => onchange(o.value)}>
      {o.label}
    </button>
  {/each}
</div>

<style>
  .seg {
    display: inline-flex;
    gap: 4px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  button {
    padding: 5px 11px;
    border: 0;
    border-radius: 6px;
    background: var(--hover);
    color: var(--muted);
    font-size: 0.82rem;
    line-height: 1.2;
    transition: background 0.12s, color 0.12s;
  }
  button:hover {
    color: var(--ink);
    background: var(--line);
  }
  button.on {
    background: var(--accent);
    color: #fff;
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
