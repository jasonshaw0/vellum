<script lang="ts">
  import type { PresetStore } from "../../pens/store";
  import { load, save } from "../storage";
  import AppearanceSection from "./AppearanceSection.svelte";
  import KeysSection from "./KeysSection.svelte";
  import NotesSection from "./NotesSection.svelte";
  import PaperSection from "./PaperSection.svelte";
  import ToolsSection from "./ToolsSection.svelte";
  import WritingSection from "./WritingSection.svelte";
  import type { SettingsStore } from "./store.svelte";

  interface Props {
    settings: SettingsStore;
    /** The notebook's pens (for the Tools section). */
    store: PresetStore;
    /** Bumps when the pens change, so lists redraw. */
    version: number;
    /** The selected pen (what "New pen" copies). */
    activeId: string;
    /** Colour/size edit of a tool, with the margin's copy-on-edit rule. */
    onquickedit(id: string, change: { color?: string; size: number }): string;
    /** Called after any change to the pen store. */
    onstorechange(): void;
    /** Closes Settings and opens the Pen Lab, on the given pen if any. */
    onopenlab(id?: string): void;
    /** The notes folder in use, and picking another one. */
    notesFolder: string;
    onchangefolder(): void;
    onclose(): void;
  }
  let { settings, store, version, activeId, onquickedit, onstorechange, onopenlab, notesFolder, onchangefolder, onclose }: Props = $props();

  /** The section list, in order. New sections are added here and rendered below. */
  const SECTIONS = [
    { id: "tools", label: "Tools" },
    { id: "paper", label: "Paper" },
    { id: "writing", label: "Writing" },
    { id: "keys", label: "Keys & buttons" },
    { id: "appearance", label: "Appearance" },
    { id: "notes", label: "Notes" },
  ] as const;
  type SectionId = (typeof SECTIONS)[number]["id"];

  const SECTION_KEY = "pcnotes.settings.section";
  const known = (v: string | null): v is SectionId => SECTIONS.some((s) => s.id === v);
  const saved = load(SECTION_KEY);
  let section: SectionId = $state(known(saved) ? saved : "tools");

  function pick(id: SectionId) {
    section = id;
    save(SECTION_KEY, id);
  }

  // Esc always closes; it is never a binding.
  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    onclose();
  }

  // A click on the dimmed page closes Settings, but not a drag that started on a control.
  let downOnBackdrop = false;

  /** Keeps the panel above the writing strip, so strip changes can be watched. */
  const belowPanel = $derived(`calc(${settings.current.writing.stripHeight * 100}vh + 40px)`);
</script>

<svelte:window onkeydown={onKey} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class="backdrop"
  onpointerdown={(e) => (downOnBackdrop = e.target === e.currentTarget)}
  onclick={(e) => {
    if (downOnBackdrop && e.target === e.currentTarget) onclose();
    downOnBackdrop = false;
  }}
>
  <div class="settings" role="dialog" aria-modal="true" aria-label="Settings" style:--below={belowPanel}>
    <nav>
      <div class="title">Settings</div>
      {#each SECTIONS as s (s.id)}
        <button type="button" class:on={section === s.id} aria-current={section === s.id ? "page" : undefined} onclick={() => pick(s.id)}>
          {s.label}
        </button>
      {/each}
    </nav>
    <main>
      <button type="button" class="close" title="Back to the notebook (Esc)" aria-label="Close settings" onclick={onclose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
      </button>
      {#if section === "tools"}
        <ToolsSection {settings} {store} {version} {activeId} {onquickedit} {onstorechange} {onopenlab} />
      {:else if section === "paper"}
        <PaperSection {settings} />
      {:else if section === "writing"}
        <WritingSection {settings} />
      {:else if section === "keys"}
        <KeysSection {settings} />
      {:else if section === "appearance"}
        <AppearanceSection {settings} />
      {:else if section === "notes"}
        <NotesSection folder={notesFolder} onchange={onchangefolder} />
      {/if}
    </main>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: rgba(12, 13, 16, 0.16);
  }
  .settings {
    position: absolute;
    top: 32px;
    left: 50%;
    transform: translateX(-50%);
    width: min(1040px, calc(100vw - 48px));
    max-height: max(calc(100vh - 32px - var(--below)), min(480px, calc(100vh - 64px)));
    min-height: min(480px, calc(100vh - 64px));
    display: flex;
    background: var(--bg);
    color: var(--ink);
    border: 1px solid var(--line);
    border-radius: 12px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.4);
    overflow: hidden;
    font-size: 0.87rem;
  }
  nav {
    width: 190px;
    flex: none;
    box-sizing: border-box;
    padding: 16px 10px;
    background: var(--panel);
    border-right: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow-y: auto;
  }
  .title {
    padding: 2px 12px 14px;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
  }
  nav button {
    padding: 8px 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--muted);
    font-size: 0.87rem;
    text-align: left;
  }
  nav button:hover {
    background: var(--hover);
    color: var(--ink);
  }
  nav button.on {
    background: var(--line);
    color: var(--ink);
    font-weight: 500;
  }
  main {
    position: relative;
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 20px 28px 24px;
  }
  /* Stays in the top-right corner while a long section scrolls. Sticky offsets count from
     main's padding, so top: -6px puts it 14px from the panel's top; the negative margins
     give the float no footprint, so nothing wraps around it. */
  .close {
    position: sticky;
    top: -6px;
    float: right;
    z-index: 2;
    margin: -6px -14px -26px -32px;
    width: 32px;
    height: 32px;
    padding: 6px;
    border: 0;
    border-radius: 8px;
    background: var(--bg);
    color: var(--muted);
  }
  .close:hover {
    background: var(--hover);
    color: var(--ink);
  }
  .close svg {
    display: block;
    width: 20px;
    height: 20px;
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  /* Shared by the sections: a heading with its reset button, then rows of label + control. */
  .settings :global(.set-head) {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 0 44px 8px 0;
    min-height: 32px;
  }
  .settings :global(.set-head h2) {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 600;
  }
  .settings :global(.set-reset) {
    margin-left: auto;
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: none;
    color: var(--muted);
    font-size: 0.78rem;
  }
  .settings :global(.set-reset:hover) {
    color: var(--ink);
    background: var(--hover);
  }
  .settings :global(.set-row) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 44px;
    padding: 4px 0;
    border-bottom: 1px solid var(--line);
  }
  .settings :global(.set-label) {
    min-width: 0;
  }
  .settings :global(.set-hint) {
    color: var(--muted);
    font-size: 0.8rem;
  }
  .settings :global(.set-note) {
    margin: 12px 0 0;
    color: var(--muted);
    font-size: 0.78rem;
    line-height: 1.45;
  }
  /* The Pen Lab slider without its own label: the row already has one. */
  .settings :global(.set-slider) {
    width: 230px;
    flex: none;
  }
  .settings :global(.set-slider label) {
    grid-template-columns: minmax(0, 1fr) 3.5rem;
  }
  .settings :global(.set-slider label > span:first-child) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
