<script module lang="ts">
  export interface DialogButton {
    label: string;
    primary?: boolean;
    danger?: boolean;
    onclick(): void;
  }
  export interface DialogSpec {
    title: string;
    message: string;
    buttons: DialogButton[];
  }
</script>

<script lang="ts">
  // An in-app dialog (never the browser's own, which would block pen input).
  let { title, message, buttons }: DialogSpec = $props();
  const refs: HTMLButtonElement[] = $state([]);
  /** The primary button, or the first one, takes focus so Enter answers the dialog. */
  const focusIndex = $derived(Math.max(0, buttons.findIndex((b) => b.primary)));
  $effect(() => refs[focusIndex]?.focus());
</script>

<div class="backdrop">
  <div class="dialog" role="dialog" aria-modal="true" aria-label={title}>
    <div class="title">{title}</div>
    <p>{message}</p>
    <div class="buttons">
      {#each buttons as b, i (b.label)}
        <button type="button" class:primary={b.primary} class:danger={b.danger} bind:this={refs[i]} onclick={b.onclick}>{b.label}</button>
      {/each}
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    background: rgba(0, 0, 0, 0.45);
  }
  .dialog {
    width: min(440px, calc(100vw - 32px));
    padding: 1.1rem 1.2rem 1rem;
    border-radius: 12px;
    background: var(--panel);
    color: var(--ink);
    border: 1px solid var(--line);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.4);
  }
  .title {
    font-weight: 600;
    font-size: 1rem;
  }
  p {
    margin: 0.6rem 0 1rem;
    font-size: 0.9rem;
    line-height: 1.4;
    color: var(--muted);
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
  }
  .buttons button {
    font-size: 0.85rem;
    padding: 0.4rem 0.9rem;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
  .danger {
    background: #c0392b;
    border-color: #c0392b;
    color: #fff;
  }
</style>
