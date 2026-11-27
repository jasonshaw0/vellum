<script lang="ts" module>
  import type { IconName } from "./Icon.svelte";
  export interface MenuItem {
    label: string;
    icon?: IconName;
    /** Shortcut hint shown on the right ("F2", "Ctrl D"). */
    hint?: string;
    danger?: boolean;
    disabled?: boolean;
    /** Opens a submenu instead of acting. */
    submenu?: MenuItem[];
    onselect?: () => void;
    /** Draws a divider above this item. */
    divider?: boolean;
  }
</script>

<script lang="ts">
  // A popover list of actions. Arrow keys move, Enter acts, Right opens a submenu, Esc closes.
  import { onMount, tick } from "svelte";
  import Icon from "./Icon.svelte";
  import Menu from "./Menu.svelte";
  import Popover, { anchorOf, type Anchor } from "./Popover.svelte";

  let {
    items,
    anchor,
    onclose,
    label,
    placement = "below",
    align = "end",
    ondone,
  }: {
    items: MenuItem[];
    anchor: Anchor;
    /** Dismissed (Esc, outside click). */
    onclose: () => void;
    /** An item was chosen; closes the whole menu chain. Defaults to onclose. */
    ondone?: () => void;
    label: string;
    placement?: "below" | "right";
    align?: "start" | "end";
  } = $props();
  const done = () => (ondone ?? onclose)();

  let list: HTMLElement;
  let sub: { items: MenuItem[]; anchor: Anchor; label: string } | null = $state(null);

  function buttons() {
    return [...list.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
  }

  function act(item: MenuItem, el: HTMLElement) {
    if (item.disabled) return;
    if (item.submenu) {
      sub = { items: item.submenu, anchor: anchorOf(el), label: item.label };
      return;
    }
    done();
    item.onselect?.();
  }

  function onkeydown(e: KeyboardEvent) {
    const bs = buttons();
    const i = bs.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") bs[(i + 1) % bs.length]?.focus();
    else if (e.key === "ArrowUp") bs[(i - 1 + bs.length) % bs.length]?.focus();
    else if (e.key === "Home") bs[0]?.focus();
    else if (e.key === "End") bs.at(-1)?.focus();
    else if (e.key === "ArrowRight" && i >= 0) {
      const item = items.filter((x) => !x.disabled)[i];
      if (item?.submenu) act(item, bs[i]!);
      else return;
    } else if (e.key === "ArrowLeft") onclose();
    else return;
    e.preventDefault();
  }

  onMount(async () => {
    await tick();
    buttons()[0]?.focus();
  });
</script>

<Popover {anchor} {onclose} {label} {placement} {align} gap={placement === "right" ? 4 : 8}>
  <div bind:this={list} class="menu" role="menu" aria-label={label} tabindex="-1" {onkeydown}>
    {#each items as item (item.label)}
      {#if item.divider}<hr />{/if}
      <button
        type="button"
        role="menuitem"
        class:danger={item.danger}
        disabled={item.disabled}
        aria-haspopup={item.submenu ? "menu" : undefined}
        onclick={(e) => act(item, e.currentTarget)}
        onpointerenter={(e) => {
          if (item.submenu && !item.disabled) act(item, e.currentTarget);
          else sub = null;
        }}
      >
        <span class="icon">{#if item.icon}<Icon name={item.icon} size={18} />{/if}</span>
        <span class="label">{item.label}</span>
        {#if item.submenu}<Icon name="chevron-right" size={16} />{:else if item.hint}<span class="hint">{item.hint}</span>{/if}
      </button>
    {/each}
  </div>
</Popover>

{#if sub}
  <Menu
    items={sub.items}
    anchor={sub.anchor}
    label={sub.label}
    placement="right"
    align="start"
    onclose={() => (sub = null)}
    ondone={() => {
      sub = null;
      done();
    }}
  />
{/if}

<style>
  .menu {
    display: grid;
    min-width: 230px;
    max-height: 70vh;
    overflow-y: auto;
    padding: var(--space-2);
    outline: none;
  }
  button {
    appearance: none;
    display: grid;
    grid-template-columns: 22px 1fr auto;
    align-items: center;
    gap: var(--space-3);
    height: 36px;
    padding: 0 var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--ui-ink);
    font: 400 14px/20px var(--font-ui);
    text-align: left;
    white-space: nowrap;
  }
  button:hover:not(:disabled),
  button:focus-visible {
    background: var(--paper-shade);
    outline: none;
  }
  button:disabled {
    color: var(--ui-muted);
    opacity: 0.55;
  }
  .danger {
    color: var(--oxblood);
  }
  .icon {
    display: grid;
    place-items: center;
    color: var(--ui-muted);
  }
  .danger .icon {
    color: var(--oxblood);
  }
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .hint {
    font-size: 12px;
    color: var(--ui-muted);
    font-variant-numeric: tabular-nums;
  }
  hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: var(--space-1) var(--space-2);
  }
</style>
