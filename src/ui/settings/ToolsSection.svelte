<script lang="ts">
  import { lookOf, type PenLook } from "../../pens/look";
  import type { PresetStore } from "../../pens/store";
  import { ERASER, LASSO, copyName, movePinned, pin, pushRecentColor, unpin } from "../../tools/tray";
  import ToolIcon from "../icons/ToolIcon.svelte";
  import QuickEdit from "../notebook/QuickEdit.svelte";
  import Toggle from "./controls/Toggle.svelte";
  import type { SettingsStore } from "./store.svelte";

  interface Props {
    settings: SettingsStore;
    store: PresetStore;
    /** Bumps when pens change, so the list redraws. */
    version: number;
    activeId: string;
    /** Returns the id actually edited (a built-in's first edit makes a copy). */
    onquickedit(id: string, change: { color?: string; size: number }): string;
    onstorechange(): void;
    onopenlab(id?: string): void;
  }
  let { settings, store, version, activeId, onquickedit, onstorechange, onopenlab }: Props = $props();

  interface Row {
    id: string;
    name: string;
    look: PenLook | "eraser" | "lasso";
    color?: string;
    size?: number;
    pinned: boolean;
    /** 1-9 for the first nine pinned rows. */
    slot: number | null;
    isPen: boolean;
  }

  const tools = $derived(settings.current.tools);

  function describe(id: string): Omit<Row, "pinned" | "slot"> | null {
    if (id === ERASER) return { id, name: "Eraser", look: "eraser", size: tools.eraserRadius, isPen: false };
    if (id === LASSO) return { id, name: "Lasso", look: "lasso", isPen: false };
    const p = store.get(id);
    return p ? { id, name: p.name, look: lookOf(p), color: p.color, size: p.size, isPen: true } : null;
  }

  const rows: Row[] = $derived.by(() => {
    void version;
    const out: Row[] = [];
    for (const id of tools.pinned) {
      const d = describe(id);
      if (d) out.push({ ...d, pinned: true, slot: out.length < 9 ? out.length + 1 : null });
    }
    const all = [...store.list().map((p) => p.id), ERASER, LASSO];
    for (const id of all) {
      if (tools.pinned.includes(id)) continue;
      const d = describe(id);
      if (d) out.push({ ...d, pinned: false, slot: null });
    }
    return out;
  });
  const pinnedCount = $derived(rows.filter((r) => r.pinned).length);

  function setPinned(id: string, on: boolean) {
    settings.update((s) => {
      s.tools = on ? pin(s.tools, id) : unpin(s.tools, id);
    });
  }
  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= pinnedCount) return;
    settings.update((s) => {
      s.tools = movePinned(s.tools, from, to);
    });
  }

  // ---------- drag to reorder ----------
  let dragFrom: number | null = $state(null);
  let dragOver: number | null = $state(null);

  // ---------- quick edit ----------
  let editing: string | null = $state(null);
  let startColor = "";
  let listEl: HTMLDivElement | undefined = $state();
  let popTop = $state(0);
  const editRow = $derived(rows.find((r) => r.id === editing));
  // The popover sits under its row. It lives outside the rows so it survives the row being
  // swapped for a copy mid-drag.
  $effect(() => {
    void rows;
    const row = editing ? listEl?.querySelector<HTMLElement>(`[data-id="${CSS.escape(editing)}"]`) : null;
    if (row) popTop = row.offsetTop + row.offsetHeight - 6;
  });
  function openEdit(r: Row) {
    if (editing === r.id) return closeEdit();
    closeEdit();
    startColor = (r.color ?? "").toLowerCase();
    editing = r.id;
  }
  function closeEdit() {
    const id = editing;
    editing = null;
    if (!id || id === ERASER) return;
    const c = store.get(id)?.color.toLowerCase();
    if (!c || c === startColor) return;
    settings.update((s) => {
      s.tools.recentColors = pushRecentColor(s.tools.recentColors, c);
    });
  }

  // ---------- new pen ----------
  function newPen() {
    closeEdit();
    const base = store.get(activeId) ?? store.list()[0]!;
    const copy = store.duplicate(base.id, copyName(base.name, store.list().map((p) => p.name)));
    onstorechange();
    onopenlab(copy.id);
  }
</script>

<div class="tools">
  <div class="set-head">
    <h2>Tools</h2>
    <button type="button" class="set-reset" onclick={newPen}>New pen</button>
  </div>
  <p class="set-hint intro">Pinned tools sit in the margin, in this order. The first nine are keys 1 to 9.</p>

  <div class="list" role="list" bind:this={listEl}>
    {#each rows as r, i (r.id)}
      {#if i === pinnedCount && pinnedCount > 0}
        <div class="divider">Not pinned</div>
      {/if}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="set-row tool-row"
        data-id={r.id}
        class:dragging={r.pinned && dragFrom === i}
        class:over={r.pinned && dragOver === i && dragFrom !== null && dragFrom !== i}
        role="listitem"
        ondragover={(e) => {
          if (dragFrom === null || !r.pinned) return;
          e.preventDefault();
          dragOver = i;
        }}
        ondrop={(e) => {
          if (dragFrom === null || !r.pinned) return;
          e.preventDefault();
          move(dragFrom, i);
          dragFrom = dragOver = null;
        }}
      >
        <span class="slot" aria-label={r.slot ? `Key ${r.slot}` : undefined}>{r.slot ?? ""}</span>
        {#if r.pinned}
          <span
            class="handle"
            role="img"
            aria-label="Drag to reorder"
            title="Drag to reorder"
            draggable="true"
            ondragstart={(e) => {
              dragFrom = i;
              e.dataTransfer?.setData("text/plain", r.id);
              if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
            }}
            ondragend={() => (dragFrom = dragOver = null)}
          >
            <svg viewBox="0 0 12 18" aria-hidden="true">
              {#each [3, 9] as x (x)}{#each [3, 9, 15] as y (y)}<circle cx={x} cy={y} r="1.4" fill="currentColor" />{/each}{/each}
            </svg>
          </span>
        {:else}
          <span class="handle none"></span>
        {/if}
        <span class="icon"><span class="scaler"><ToolIcon look={r.look} color={r.color} size={r.size} orientation="up" /></span></span>
        <span class="set-label name">{r.name}{#if r.id === activeId}<span class="set-hint sel">(selected)</span>{/if}</span>

        <span class="actions">
          {#if r.pinned}
            <button type="button" class="mini" title="Move up" aria-label="Move {r.name} up" disabled={i === 0} onclick={() => move(i, i - 1)}>
              <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 8l4-4 4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
            <button type="button" class="mini" title="Move down" aria-label="Move {r.name} down" disabled={i === pinnedCount - 1} onclick={() => move(i, i + 1)}>
              <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
            </button>
          {:else}
            <span class="mini-gap"></span><span class="mini-gap"></span>
          {/if}
          {#if r.look !== "lasso"}
            <button type="button" class="text qe" data-popover-trigger aria-expanded={editing === r.id} onclick={() => openEdit(r)}>Colour &amp; size</button>
          {:else}
            <span class="text-gap"></span>
          {/if}
          {#if r.isPen}
            <button type="button" class="text lab" onclick={() => onopenlab(r.id)}>Open in Pen Lab</button>
          {:else}
            <span class="lab-gap"></span>
          {/if}
          <Toggle value={r.pinned} label="Pin {r.name}" onchange={(v) => setPinned(r.id, v)} />
        </span>
      </div>
    {/each}
    {#if editing && editRow}
      <div class="pop" style:top="{popTop}px">
        <QuickEdit
          kind={editRow.isPen ? "pen" : "eraser"}
          color={editRow.color}
          size={editRow.size ?? 3}
          recent={tools.recentColors}
          onchange={(c) => {
            // A built-in's first edit makes a copy; follow it so the same popover keeps working.
            editing = onquickedit(editing!, c);
          }}
          onclose={closeEdit}
        />
      </div>
    {/if}
  </div>
</div>

<style>
  .intro {
    margin: 0 0 8px;
  }
  .tool-row {
    position: relative;
    min-height: 68px;
    gap: 10px;
    justify-content: flex-start;
  }
  .tool-row.dragging {
    opacity: 0.4;
  }
  .tool-row.over {
    box-shadow: inset 0 2px 0 var(--accent);
  }
  .slot {
    width: 1.2rem;
    flex: none;
    text-align: right;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .handle {
    width: 20px;
    height: 32px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--muted);
    cursor: grab;
  }
  .handle.none {
    cursor: default;
  }
  .handle svg {
    width: 10px;
    height: 16px;
  }
  /* The upright cartoon is 44x168; shown at a third of that, its barrel runs just past the viewBox. */
  .icon {
    position: relative;
    width: 20px;
    height: 60px;
    flex: none;
  }
  .scaler {
    position: absolute;
    top: 2px;
    left: 2px;
    display: block;
    width: 44px;
    height: 168px;
    transform: scale(0.33);
    transform-origin: 0 0;
  }
  .name {
    flex: 1;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }
  .mini {
    width: 26px;
    height: 26px;
    padding: 5px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: none;
    color: var(--muted);
  }
  .mini svg {
    display: block;
    width: 14px;
    height: 14px;
  }
  .mini:hover:not(:disabled) {
    color: var(--ink);
    background: var(--hover);
  }
  .mini:disabled {
    opacity: 0.35;
  }
  .mini-gap {
    width: 26px;
  }
  .text-gap,
  .qe {
    width: 112px;
  }
  .lab-gap,
  .lab {
    width: 124px;
  }
  .sel {
    margin-left: 6px;
  }
  .text {
    padding: 4px 8px;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: none;
    color: var(--muted);
    font-size: 0.78rem;
    white-space: nowrap;
    text-align: center;
    box-sizing: border-box;
  }
  .text:hover {
    color: var(--ink);
    background: var(--hover);
  }
  .divider {
    margin: 14px 0 0;
    padding-bottom: 4px;
    font-size: 0.72rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--muted);
    border-bottom: 1px solid var(--line);
  }
  .list {
    position: relative;
  }
  .pop {
    position: absolute;
    right: 0;
    z-index: 5;
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
