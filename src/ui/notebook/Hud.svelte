<script lang="ts">
  import type { PenPreset } from "../../pens/types";

  interface Props {
    date: string;
    pen: PenPreset;
    tool: string;
    zoom: number;
    selected: number;
    unsaved?: boolean;
  }
  let { date, pen, tool, zoom, selected, unsaved = false }: Props = $props();
</script>

<!-- Status only: the whole window is the writing surface in zoom mode, so nothing here takes input. -->
<div class="hud">
  <span class="date">{date}</span>
  {#if unsaved}<span class="unsaved">Not saved: storage is full</span>{/if}
  <span class="pen"><span class="swatch" style:background={pen.color}></span>{pen.name}</span>
  {#if tool !== "pen"}<span class="tool">{tool}</span>{/if}
  {#if selected > 0}<span>{selected} selected</span>{/if}
  <span class="muted">box ×{zoom.toFixed(2)}</span>
  <span class="muted keys">WASD move · Q/E zoom · Alt+pen pan · M whole page · Space along · Enter next line · X eraser · L lasso · P pens</span>
</div>

<style>
  .hud {
    position: absolute;
    left: 8px;
    top: 8px;
    display: flex;
    gap: 0.9rem;
    align-items: center;
    padding: 0.3rem 0.7rem;
    border-radius: 6px;
    background: rgba(31, 36, 48, 0.82);
    color: #fff;
    font-size: 0.8rem;
    pointer-events: none;
    z-index: 3;
  }
  .swatch {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    margin-right: 0.35rem;
    border: 1px solid rgba(255, 255, 255, 0.5);
  }
  .tool {
    text-transform: capitalize;
    color: #ffd27a;
  }
  .unsaved {
    color: #ff8a80;
    font-weight: 600;
  }
  .muted {
    color: rgba(255, 255, 255, 0.6);
  }
</style>
