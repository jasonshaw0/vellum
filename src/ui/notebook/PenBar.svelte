<script lang="ts">
  import type { PenPreset } from "../../pens/types";
  import type { Tool } from "./tool";

  interface Props {
    presets: PenPreset[];
    activeId: string;
    tool: Tool;
    canUndo: boolean;
    canRedo: boolean;
    onpen: (id: string) => void;
    ontool: (t: Tool) => void;
    onundo: () => void;
    onredo: () => void;
    onmode: () => void;
    onlab: () => void;
  }
  let { presets, activeId, tool, canUndo, canRedo, onpen, ontool, onundo, onredo, onmode, onlab }: Props = $props();
</script>

<div class="bar">
  <div class="pens">
    {#each presets as p, i (p.id)}
      <button
        class="pen"
        class:active={tool === "pen" && p.id === activeId}
        title="{p.name}{i < 9 ? ` (${i + 1})` : ''}"
        onclick={() => onpen(p.id)}
      >
        <span class="swatch" style:background={p.color} style:opacity={Math.max(0.35, p.opacity)}></span>
        {#if i < 9}<span class="num">{i + 1}</span>{/if}
      </button>
    {/each}
  </div>
  <span class="sep"></span>
  <button class:active={tool === "eraser"} onclick={() => ontool(tool === "eraser" ? "pen" : "eraser")} title="Eraser (X)">Eraser</button>
  <button class:active={tool === "lasso"} onclick={() => ontool(tool === "lasso" ? "pen" : "lasso")} title="Lasso (L)">Lasso</button>
  <span class="sep"></span>
  <button onclick={onundo} disabled={!canUndo} title="Undo (Ctrl+Z)">Undo</button>
  <button onclick={onredo} disabled={!canRedo} title="Redo (Ctrl+Y)">Redo</button>
  <span class="sep"></span>
  <button onclick={onmode} title="Zoom box (M)">Zoom box</button>
  <button onclick={onlab} title="Pen Lab (P)">Pen Lab</button>
</div>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }
  .pens {
    display: flex;
    gap: 0.25rem;
    overflow-x: auto;
  }
  .pen {
    position: relative;
    width: 32px;
    height: 32px;
    padding: 0;
    display: grid;
    place-items: center;
  }
  .swatch {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 1px solid var(--line);
  }
  .num {
    position: absolute;
    right: 2px;
    bottom: 0;
    font-size: 0.6rem;
    color: var(--muted);
  }
  .active {
    background: var(--selected);
    border-color: var(--accent);
  }
  .sep {
    width: 1px;
    height: 22px;
    background: var(--line);
    margin: 0 0.2rem;
  }
</style>
