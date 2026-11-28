<script lang="ts">
  // The page map: a thumbnail of every sheet in the note, the part in view outlined in
  // oxblood (drag it to scroll), and sheet paging below. Infinite paper shows one tall
  // thumbnail of the writing so far.
  import { sheetBounds, type LayoutLike } from "../../doc/sheets";
  import { PAGE_WIDTH } from "../../engine/constants";
  import type { PreparedStroke } from "../../render/prepared";
  import IconButton from "../kit/IconButton.svelte";
  import SheetView, { type SheetPaint } from "./SheetView.svelte";

  interface Props {
    /** The note's sheet layout (PDF notes have sheets of different heights). */
    layout: LayoutLike;
    sheets: number;
    current: number;
    prepared: PreparedStroke[];
    version: number;
    paint: SheetPaint;
    /** The part of the current sheet in view, in note units. */
    visible: { top: number; bottom: number };
    width: number;
    height: number;
    ongo(sheet: number): void;
    onscroll(top: number): void;
  }
  let { layout, sheets, current, prepared, version, paint, visible, width, height, ongo, onscroll }: Props = $props();

  const thumbW = $derived(width - 6);
  const scale = $derived(thumbW / PAGE_WIDTH);
  const infinite = $derived((typeof layout === "string" ? layout : layout.size) === "infinite");
  /** Infinite paper: the writing so far plus a screenful. */
  const extent = $derived.by(() => {
    if (!infinite) return 0;
    void version;
    let max = visible.bottom;
    for (const p of prepared) max = Math.max(max, p.geom.bbox.maxY);
    return max + 200;
  });
  const thumbH = (i: number) => {
    const b = sheetBounds(layout, i);
    return Math.round((Number.isFinite(b.bottom) ? b.bottom - b.top : extent) * scale);
  };
  const viewFor = (i: number) => ({ rect: { x: 0, y: 0, w: thumbW, h: thumbH(i) }, origin: { x: 0, y: sheetBounds(layout, i).top }, scale });
  /** The thumbnails don't need the header text or the margin hairlines' precision. */
  const thumbPaint = $derived({ ...paint, header: null });

  let list: HTMLElement | undefined = $state();
  const frame = $derived.by(() => {
    const b = sheetBounds(layout, current);
    const top = (visible.top - b.top) * scale;
    const h = Math.max(8, (visible.bottom - visible.top) * scale);
    return { top, h: Math.min(h, thumbH(current) - Math.max(0, top)) };
  });

  // Keep the current sheet's thumbnail in view in the list.
  $effect(() => {
    void current;
    list?.querySelector<HTMLElement>(`[data-sheet="${current}"]`)?.scrollIntoView({ block: "nearest" });
  });

  function dragFrame(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const b = sheetBounds(layout, current);
    const host = el.parentElement!;
    const at = (ev: PointerEvent) => {
      const r = host.getBoundingClientRect();
      const y = (ev.clientY - r.top) / scale + b.top - (visible.bottom - visible.top) / 2;
      onscroll(y);
    };
    at(e);
    const move = (ev: PointerEvent) => at(ev);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  }
</script>

<nav class="map" aria-label="Page map" style:width="{width}px" style:height="{height}px">
  <div class="list" bind:this={list}>
    {#each { length: infinite ? 1 : sheets } as _, i (i)}
      <div class="thumb" class:current={i === current} data-sheet={i} style:width="{thumbW}px" style:height="{thumbH(i)}px">
        <SheetView view={viewFor(i)} sheet={sheetBounds(layout, i)} {prepared} {version} paint={thumbPaint} />
        {#if i === current}
          <div class="frame" role="scrollbar" aria-controls="page" aria-orientation="vertical" aria-valuenow={Math.round(frame.top)} tabindex="-1" style:top="{frame.top}px" style:height="{frame.h}px" onpointerdown={dragFrame}></div>
        {:else}
          <button type="button" class="go" aria-label="Sheet {i + 1}" title="Sheet {i + 1}" onclick={() => ongo(i)}></button>
        {/if}
      </div>
    {/each}
  </div>
  {#if !infinite}
    <div class="paging">
      <IconButton icon="chevron-up" label="Previous sheet" tone="bare" size={28} disabled={current <= 0} onclick={() => ongo(current - 1)} />
      <span class="count tabular">{current + 1} / {sheets}</span>
      <IconButton icon="chevron-down" label="Next sheet" tone="bare" size={28} onclick={() => ongo(current + 1)} />
    </div>
  {/if}
</nav>

<style>
  .map {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-2);
  }
  .list {
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: none;
    display: grid;
    gap: 8px;
    padding: 3px;
    border-radius: var(--radius-sm);
    background: var(--paper-shade);
    box-shadow: inset 0 0 0 1px var(--line);
  }
  .thumb {
    position: relative;
    border-radius: 2px;
    box-shadow: 0 1px 2px rgba(52, 42, 37, 0.12);
    overflow: hidden;
    opacity: 0.8;
  }
  .thumb.current {
    opacity: 1;
  }
  .frame {
    position: absolute;
    left: 0;
    right: 0;
    border: 1.5px solid var(--oxblood);
    border-radius: 4px;
    background: color-mix(in srgb, var(--oxblood-soft) 45%, transparent);
    cursor: grab;
    touch-action: none;
  }
  .go {
    position: absolute;
    inset: 0;
    border: 0;
    background: transparent;
    padding: 0;
  }
  .go:hover {
    background: color-mix(in srgb, var(--oxblood-soft) 35%, transparent);
  }
  .paging {
    flex: none;
    display: grid;
    justify-items: center;
    gap: 2px;
  }
  .count {
    font: 500 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
</style>
