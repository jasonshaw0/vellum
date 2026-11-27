<script lang="ts">
  // Minimise, maximise/restore and close, drawn in the house style (the native frame is off).
  import { onMount } from "svelte";
  import Icon from "../kit/Icon.svelte";
  import { closeWindow, framed, isMaximized, minimize, onResized, toggleMaximize } from "./window";

  let maximized = $state(false);
  const show = framed();

  onMount(() => {
    if (!show) return;
    let off: (() => void) | null = null;
    let gone = false;
    const sync = () => void isMaximized().then((m) => (maximized = m));
    sync();
    void onResized(sync).then((f) => (gone ? f() : (off = f)));
    return () => {
      gone = true;
      off?.();
    };
  });
</script>

{#if show}
  <div class="controls" data-no-drag>
    <button type="button" aria-label="Minimise" title="Minimise" onclick={() => void minimize()}><Icon name="win-min" size={16} /></button>
    <button type="button" aria-label={maximized ? "Restore" : "Maximise"} title={maximized ? "Restore" : "Maximise"} onclick={() => void toggleMaximize()}>
      <Icon name={maximized ? "win-restore" : "win-max"} size={16} />
    </button>
    <button type="button" class="close" aria-label="Close" title="Close" onclick={() => void closeWindow()}><Icon name="close" size={16} /></button>
  </div>
{/if}

<style>
  .controls {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  button {
    appearance: none;
    width: 36px;
    height: 32px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--ui-muted);
    display: grid;
    place-items: center;
    transition: background-color 0.12s ease, color 0.12s ease;
  }
  button:hover {
    background: var(--desk-raised);
    color: var(--ui-ink);
  }
  .close:hover {
    background: var(--oxblood);
    color: var(--on-oxblood);
  }
</style>
