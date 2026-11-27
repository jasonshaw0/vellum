<script lang="ts">
  // The app header, sitting straight on the desk: wordmark and breadcrumb (with the note's
  // menu), the view switch, save status, undo/redo, Library and Settings, window controls.
  // Its empty space drags the window.
  import WindowControls from "../app/WindowControls.svelte";
  import { dragFromBar } from "../app/window";
  import Breadcrumb from "../kit/Breadcrumb.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import SaveStatus from "../kit/SaveStatus.svelte";
  import SegmentedControl from "../kit/SegmentedControl.svelte";
  import Wordmark from "../kit/Wordmark.svelte";
  import type { DeskMode } from "../../view/layout";

  interface Props {
    course: string;
    note: string;
    mode: DeskMode;
    saveState: "saved" | "saving" | "error";
    savedAt: string;
    saveError: string | null;
    canUndo: boolean;
    canRedo: boolean;
    readonly: boolean;
    onmode(m: DeskMode): void;
    onundo(): void;
    onredo(): void;
    onlibrary(): void;
    onsettings(): void;
    onnotemenu(el: HTMLElement): void;
  }
  let p: Props = $props();
</script>

<!-- The bar's empty space drags the window (mouse or pen); keyboard users have the OS shortcuts. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<header class="bar" onpointerdown={dragFromBar}>
  <div class="left">
    <Wordmark />
    <span class="vl-divider-v" aria-hidden="true"></span>
    <div class="crumbs">
      <Breadcrumb items={[{ label: p.course, onclick: p.onlibrary }, { label: p.note }]} />
      <IconButton icon="more" label="Note menu" tone="bare" size={32} onclick={(e) => p.onnotemenu(e.currentTarget)} aria-haspopup="menu" />
    </div>
    {#if p.readonly}<span class="readonly" title="This note was made by a newer Vellum">Read-only</span>{/if}
  </div>
  <SegmentedControl
    label="View"
    value={p.mode}
    onchange={p.onmode}
    options={[
      { value: "strip", label: "Strip" },
      { value: "whole", label: "Whole page" },
      { value: "focus", label: "Focus" },
    ]}
  />
  <div class="right">
    <SaveStatus state={p.saveState} time={p.savedAt} error={p.saveError ?? undefined} />
    <IconButton icon="undo" label="Undo" disabled={!p.canUndo} onclick={p.onundo} size={36} />
    <IconButton icon="redo" label="Redo" disabled={!p.canRedo} onclick={p.onredo} size={36} />
    <span class="vl-divider-v" aria-hidden="true"></span>
    <IconButton icon="grid" label="Library" onclick={p.onlibrary} size={36} />
    <IconButton icon="sliders" label="Settings" onclick={p.onsettings} size={36} />
    <WindowControls />
  </div>
</header>

<style>
  .bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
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
    gap: var(--space-4);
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
