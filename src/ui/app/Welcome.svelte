<script lang="ts">
  // First run, or the notes folder can't be opened: nothing is written until a folder is chosen.
  import Button from "../kit/Button.svelte";
  import Icon from "../kit/Icon.svelte";
  import Wordmark from "../kit/Wordmark.svelte";
  import WindowControls from "./WindowControls.svelte";
  import { dragFromBar } from "./window";

  interface Props {
    reason: string | null;
    /** A Vellum subfolder to use instead, when the chosen folder has other files. */
    offerSubfolder: string | null;
    busy: boolean;
    onchoose(): void;
    onsubfolder(): void;
  }
  let { reason, offerSubfolder, busy, onchoose, onsubfolder }: Props = $props();
</script>

<div class="welcome">
  <!-- The bar's empty space drags the window (mouse or pen); keyboard users have the OS shortcuts. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<header class="bar" onpointerdown={dragFromBar}>
    <span class="grow"></span>
    <WindowControls />
  </header>
  <main>
    <img class="logo" src="/vellum.svg" alt="" width="96" height="96" />
    <Wordmark />
    {#if reason}
      <h1>Your notes folder</h1>
      <p class="reason" role="alert"><Icon name="alert" size={18} />{reason}</p>
    {:else}
      <h1>A notebook for your pen tablet</h1>
      <p>Pick a folder for your notes. Every notebook, pen and setting is saved there as plain files, so backing up that folder backs up everything.</p>
      <p class="hint">A new folder such as <code>Documents\Vellum</code> works well.</p>
    {/if}
    <div class="buttons">
      {#if offerSubfolder}
        <Button variant="primary" icon="folder" disabled={busy} onclick={onsubfolder}>Use {offerSubfolder}</Button>
        <Button disabled={busy} onclick={onchoose}>Choose another folder…</Button>
      {:else}
        <Button variant="primary" icon="folder-open" disabled={busy} onclick={onchoose}>Choose notes folder…</Button>
      {/if}
    </div>
  </main>
</div>

<style>
  .welcome {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    background: var(--desk);
  }
  .bar {
    display: flex;
    align-items: center;
    height: 48px;
    padding: 0 var(--space-3);
  }
  .grow {
    flex: 1;
  }
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    max-width: 560px;
    margin: 0 auto;
    padding: 0 var(--space-5) 80px;
    text-align: center;
  }
  .logo {
    margin-bottom: var(--space-2);
    filter: drop-shadow(0 18px 24px rgba(52, 42, 37, 0.25));
  }
  h1 {
    margin: var(--space-2) 0 0;
    font: 400 44px/48px var(--font-serif);
    letter-spacing: -0.015em;
  }
  p {
    margin: 0;
    font: 400 16px/24px var(--font-ui);
    color: var(--ui-muted);
  }
  .hint code {
    font: 500 14px/20px var(--font-mono);
    color: var(--ui-ink);
  }
  .reason {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    background: var(--oxblood-soft);
    color: var(--oxblood);
    text-align: left;
    overflow-wrap: anywhere;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2);
    margin-top: var(--space-4);
  }
</style>
