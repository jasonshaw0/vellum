<script lang="ts">
  // Text button. primary: ui-ink fill (the one main action); danger: oxblood fill;
  // quiet: no border (secondary actions in a footer); default: hairline pill.
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import Icon, { type IconName } from "./Icon.svelte";

  interface Props extends Omit<HTMLButtonAttributes, "children"> {
    variant?: "default" | "primary" | "danger" | "quiet";
    icon?: IconName;
    size?: "md" | "sm";
    children: Snippet;
  }
  let { variant = "default", icon, size = "md", class: klass = "", children, ...rest }: Props = $props();
</script>

<button type="button" class="btn {variant} {size} {klass}" {...rest}>
  {#if icon}<Icon name={icon} size={size === "sm" ? 16 : 18} />{/if}
  <span>{@render children()}</span>
</button>

<style>
  .btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    height: 36px;
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    border: 1px solid var(--line-strong);
    background: transparent;
    color: var(--ui-ink);
    font: 500 14px/20px var(--font-ui);
    white-space: nowrap;
    transition: background-color 0.16s ease;
  }
  .btn.sm {
    height: 30px;
    padding: 0 var(--space-3);
    font-size: 13px;
  }
  .btn:hover:not(:disabled) {
    background: var(--paper-shade);
  }
  .btn.primary {
    background: var(--ui-ink);
    border-color: var(--ui-ink);
    color: var(--paper);
  }
  .btn.primary:hover:not(:disabled) {
    background: color-mix(in srgb, var(--ui-ink) 86%, var(--paper));
  }
  .btn.danger {
    background: var(--oxblood);
    border-color: var(--oxblood);
    color: var(--on-oxblood);
  }
  .btn.danger:hover:not(:disabled) {
    background: color-mix(in srgb, var(--oxblood) 86%, var(--paper));
  }
  .btn.quiet {
    border-color: transparent;
    color: var(--ui-muted);
  }
  .btn.quiet:hover:not(:disabled) {
    color: var(--ui-ink);
  }
  .btn:disabled {
    opacity: 0.55;
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
