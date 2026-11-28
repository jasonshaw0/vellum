<script lang="ts">
  // The app header, sitting straight on the desk: wordmark and breadcrumb (with the note's
  // menu), the notebooks sidebar toggle, save status, the writing strip and Focus toggles,
  // the calculator, Settings, window controls.
  // Its empty space drags the window.
  import WindowControls from "../app/WindowControls.svelte";
  import { dragFromBar } from "../app/window";
  import Breadcrumb from "../kit/Breadcrumb.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import SaveStatus from "../kit/SaveStatus.svelte";
  import Wordmark from "../kit/Wordmark.svelte";

  interface Props {
    course: string;
    note: string;
    strip: boolean;
    sidebar: boolean;
    saveState: "saved" | "saving" | "error";
    savedAt: string;
    saveError: string | null;
    readonly: boolean;
    onstrip(on: boolean): void;
    onfocus(): void;
    onsidebar(): void;
    onsettings(): void;
    oncalculator(): void;
    onnotemenu(el: HTMLElement): void;
  }
  let p: Props = $props();
</script>

<!-- The bar's empty space drags the window (mouse or pen); keyboard users have the OS shortcuts. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<header class="bar" onpointerdown={dragFromBar}>
  <div class="left">
    <Wordmark />
    <IconButton icon="sidebar" label="Notebooks (O)" pressed={p.sidebar} onclick={p.onsidebar} size={32} />
    <span class="vl-divider-v" aria-hidden="true"></span>
    <div class="crumbs">
      <Breadcrumb items={[{ label: p.course, onclick: p.onsidebar }, { label: p.note }]} />
      <IconButton icon="more" label="Note menu" tone="bare" size={32} onclick={(e) => p.onnotemenu(e.currentTarget)} aria-haspopup="menu" />
    </div>
    {#if p.readonly}<span class="readonly" title="This note was made by a newer Vellum">Read-only</span>{/if}
  </div>
  <div class="right">
    <SaveStatus state={p.saveState} time={p.savedAt} error={p.saveError ?? undefined} />
    <IconButton icon="strip" label="Writing strip (M)" pressed={p.strip} onclick={() => p.onstrip(!p.strip)} size={32} />
    <IconButton icon="expand" label="Focus (F)" onclick={p.onfocus} size={32} />
    <span class="vl-divider-v" aria-hidden="true"></span>
    <IconButton icon="calculator" label="Calculator" onclick={p.oncalculator} size={32} />
    <IconButton icon="sliders" label="Settings" onclick={p.onsettings} size={32} />
    <WindowControls />
  </div>
</header>

<style>
  .bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-4);
    height: 58px;
    padding: 0 var(--space-3) 0 32px;
    background: var(--desk);
  }
  .left,
  .right {
    display: flex;
    align-items: center;
    min-width: 0;
  }
  .left {
    gap: var(--space-3);
  }
  .left > :global(.vl-iconbtn) {
    flex: none;
    margin-left: calc(-1 * var(--space-1));
  }
  .crumbs {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
  }
  .right {
    justify-content: flex-end;
    gap: 6px;
  }
  .right :global(.vl-save) {
    margin-right: var(--space-4);
    white-space: nowrap;
  }
  .right :global(.vl-divider-v) {
    margin: 0 6px;
    height: 20px;
  }
  .right :global(.vl-iconbtn) {
    flex: none;
  }
  .readonly {
    flex: none;
    font: 500 12px/16px var(--font-ui);
    color: var(--oxblood);
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: var(--oxblood-soft);
  }
  :global(.vl-crumbs) {
    font-size: 15px;
  }
</style>
