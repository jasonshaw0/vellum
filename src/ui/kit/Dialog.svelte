<script lang="ts" module>
  export interface DialogButton {
    label: string;
    primary?: boolean;
    danger?: boolean;
    onclick: () => void;
  }
  export interface DialogSpec {
    title: string;
    message: string;
    buttons: DialogButton[];
    /** Esc and the scrim do this; defaults to the first non-primary button. */
    oncancel?: () => void;
  }
</script>

<script lang="ts">
  import Button from "./Button.svelte";
  import Sheet from "./Sheet.svelte";

  let { title, message, buttons, oncancel }: DialogSpec = $props();
  const cancel = () => (oncancel ?? buttons.find((b) => !b.primary && !b.danger)?.onclick ?? buttons[0]?.onclick)?.();
</script>

<Sheet label={title} width={440} onclose={cancel} scrim="plain">
  <div class="body">
    <h2 class="type-title">{title}</h2>
    <p>{message}</p>
  </div>
  <footer>
    {#each buttons as b (b.label)}
      <Button variant={b.danger ? "danger" : b.primary ? "primary" : "default"} onclick={b.onclick} data-autofocus={b.primary ? "" : undefined}>{b.label}</Button>
    {/each}
  </footer>
</Sheet>

<style>
  .body {
    padding: var(--space-5) var(--space-5) var(--space-3);
  }
  h2 {
    margin: 0 0 var(--space-2);
  }
  p {
    margin: 0;
    color: var(--ui-muted);
    overflow-wrap: anywhere;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding: var(--space-4) var(--space-5) var(--space-5);
  }
</style>
