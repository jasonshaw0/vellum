<script lang="ts">
  // Single-line text input with a meaningful (line-strong) border.
  import type { HTMLInputAttributes } from "svelte/elements";
  import Icon, { type IconName } from "./Icon.svelte";

  interface Props extends HTMLInputAttributes {
    value: string;
    icon?: IconName;
    el?: HTMLInputElement;
  }
  let { value = $bindable(), icon, el = $bindable(), class: klass = "", ...rest }: Props = $props();
</script>

<label class="field {klass}" class:has-icon={!!icon}>
  {#if icon}<Icon name={icon} size={16} />{/if}
  <input type="text" bind:value bind:this={el} spellcheck="false" autocomplete="off" {...rest} />
</label>

<style>
  .field {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: 36px;
    padding: 0 var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ui-muted);
  }
  .field:focus-within {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: none;
    padding: 0;
    color: var(--ui-ink);
    font: 400 14px/20px var(--font-ui);
  }
  input::placeholder {
    color: var(--ui-muted);
  }
</style>
