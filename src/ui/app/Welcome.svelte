<script lang="ts">
  // First run, or the notes folder can't be opened: nothing is written until a folder is chosen.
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
  <div class="card">
    <img class="logo" src="/vellum.svg" alt="" width="72" height="72" />
    <h1>Vellum</h1>
    {#if reason}
      <p class="reason">{reason}</p>
    {:else}
      <p>Pick a folder for your notes. Every course, page, pen and setting is saved there, so backing up that folder backs up everything.</p>
      <p class="hint">A new folder such as <code>Documents\Vellum</code> works well.</p>
    {/if}
    <div class="buttons">
      {#if offerSubfolder}
        <button type="button" class="primary" disabled={busy} onclick={onsubfolder}>Use {offerSubfolder}</button>
        <button type="button" disabled={busy} onclick={onchoose}>Choose another folder…</button>
      {:else}
        <button type="button" class="primary" disabled={busy} onclick={onchoose}>Choose notes folder…</button>
      {/if}
    </div>
  </div>
</div>

<style>
  .welcome {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: var(--bg);
  }
  .card {
    width: min(480px, calc(100vw - 32px));
    padding: 1.6rem 1.8rem;
    border-radius: 14px;
    background: var(--panel);
    border: 1px solid var(--line);
  }
  .logo {
    display: block;
    margin-bottom: 0.9rem;
  }
  h1 {
    margin: 0 0 0.8rem;
    font-size: 1.4rem;
  }
  p {
    font-size: 0.92rem;
    line-height: 1.45;
    margin: 0 0 0.7rem;
  }
  .hint {
    color: var(--muted);
  }
  .reason {
    color: #d93a30;
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: 1rem;
  }
  .buttons button {
    font-size: 0.9rem;
    padding: 0.5rem 1rem;
    overflow-wrap: anywhere;
    text-align: left;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #fff;
  }
</style>
