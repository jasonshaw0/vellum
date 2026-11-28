<script lang="ts">
  // The calculator's Gemini API key: kept in Windows Credential Manager by the app (never in
  // the notes folder or settings file). Only the handwriting is sent to Gemini; the maths is
  // worked out on this computer.
  import { invoke, isTauri } from "@tauri-apps/api/core";
  import { onMount } from "svelte";
  import { readError } from "../../calc/read";
  import Button from "../kit/Button.svelte";
  import Row from "../kit/Row.svelte";

  const desktop = isTauri();
  let stored = $state(false);
  let draft = $state("");
  let busy = $state(false);
  let note: { ok: boolean; text: string } | null = $state(null);

  onMount(async () => {
    if (desktop) stored = await invoke<boolean>("calc_key_status").catch(() => false);
  });

  async function run(fn: () => Promise<void>) {
    busy = true;
    note = null;
    try {
      await fn();
    } catch (e) {
      note = { ok: false, text: readError(typeof e === "string" ? new Error(e) : e) };
    } finally {
      busy = false;
    }
  }
  const saveKey = () =>
    run(async () => {
      await invoke("calc_key_set", { key: draft });
      draft = "";
      stored = true;
      await invoke("calc_key_test");
      note = { ok: true, text: "Saved, and Gemini answered." };
    });
  const test = () =>
    run(async () => {
      await invoke("calc_key_test");
      note = { ok: true, text: "Gemini answered: the key works." };
    });
  const remove = () =>
    run(async () => {
      await invoke("calc_key_clear");
      stored = false;
      note = { ok: true, text: "The key was removed." };
    });
</script>

<h3 class="section-label">Handwriting</h3>
{#if !desktop}
  <p class="lead">The calculator reads handwriting in the desktop app.</p>
{:else}
  <Row label="Gemini API key" hint={stored ? "A key is stored in Windows Credential Manager." : "Needed to read handwriting. Get one at aistudio.google.com."}>
    <div class="key">
      <input
        type="password"
        placeholder={stored ? "••••••••  (replace)" : "Paste your key"}
        autocomplete="off"
        spellcheck="false"
        aria-label="Gemini API key"
        bind:value={draft}
        onkeydown={(e) => e.key === "Enter" && draft.trim() && saveKey()}
      />
      <Button size="sm" variant="primary" disabled={busy || !draft.trim()} onclick={saveKey}>Save</Button>
    </div>
  </Row>
  {#if stored}
    <Row label="Check the key" hint="Sends a one-word request to Gemini.">
      <div class="key">
        <Button size="sm" disabled={busy} onclick={test}>Test</Button>
        <Button size="sm" disabled={busy} onclick={remove}>Remove</Button>
      </div>
    </Row>
  {/if}
  {#if note}<p class="note" class:bad={!note.ok} role="status">{note.text}</p>{/if}
{/if}
<p class="lead">Each line you write is sent to Google's Gemini (gemini-3.5-flash-lite) as a small image to be read; nothing else from your notes is sent. The maths itself is worked out on this computer with SymPy. Open the calculator from the top bar, or give it a key in Keys &amp; buttons.</p>

<style>
  .key {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }
  input {
    width: 240px;
    height: 32px;
    padding: 0 var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ui-ink);
    font: 400 14px/20px var(--font-ui);
  }
  input:focus {
    outline: 2px solid var(--focus);
    outline-offset: 1px;
  }
  .lead {
    margin: var(--space-3) 0;
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
  }
  .note {
    margin: var(--space-2) var(--space-3);
    font: 400 13px/18px var(--font-ui);
    color: var(--status-saved);
  }
  .note.bad {
    color: var(--oxblood);
  }
</style>
