<script lang="ts">
  // A small sheet that asks for one line of text (renaming a note).
  import Button from "../kit/Button.svelte";
  import Sheet from "../kit/Sheet.svelte";
  import TextField from "../kit/TextField.svelte";

  interface Props {
    title: string;
    label: string;
    initial: string;
    confirm: string;
    onsubmit(text: string): void;
    oncancel(): void;
  }
  let { title, label, initial, confirm, onsubmit, oncancel }: Props = $props();
  // svelte-ignore state_referenced_locally
  let value = $state(initial);
  let el: HTMLInputElement | undefined = $state();
  $effect(() => {
    el?.focus();
    el?.select();
  });
  const submit = () => {
    const t = value.trim();
    if (t) onsubmit(t);
  };
</script>

<Sheet label={title} width={460} onclose={oncancel} scrim="plain">
  <form
    onsubmit={(e) => {
      e.preventDefault();
      submit();
    }}
  >
    <h2 class="type-title">{title}</h2>
    <TextField bind:value bind:el aria-label={label} placeholder={label} />
    <footer>
      <Button variant="quiet" onclick={oncancel}>Cancel</Button>
      <Button variant="primary" type="submit" disabled={!value.trim()}>{confirm}</Button>
    </footer>
  </form>
</Sheet>

<style>
  form {
    display: grid;
    gap: var(--space-4);
    padding: var(--space-5);
  }
  h2 {
    margin: 0;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }
</style>
