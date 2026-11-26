<script module lang="ts">
  import type { PenLook } from "../../pens/look";
  import type { ToolId } from "../../tools/tray";

  export interface MarginTool {
    id: ToolId;
    look: PenLook | "eraser" | "lasso";
    color?: string;
    size?: number;
    name: string;
  }
</script>

<script lang="ts">
  import { flip } from "svelte/animate";
  import { fly } from "svelte/transition";
  import ToolIcon from "../icons/ToolIcon.svelte";

  interface Props {
    tools: MarginTool[];
    currentId: ToolId;
    open: boolean;
    tuckDelayMs: number;
    onpick(id: ToolId): void;
    /** The selected tool was clicked again; `at` is the screen point just right of it. */
    onreselect(id: ToolId, at: { x: number; y: number }): void;
    onopenchange(open: boolean): void;
    onlab(): void;
    onsettings(): void;
    onlibrary(): void;
  }
  let { tools, currentId, open, tuckDelayMs, onpick, onreselect, onopenchange, onlab, onsettings, onlibrary }: Props = $props();

  // A tool lying tip-right is 168 px long, its barrel end drawn 8 px past the left of its
  // box (ToolIcon draws to y=176 in a 168 viewBox) and the selected one slides 12 px out.
  const LENGTH = 168;
  const TAIL = 8;
  const RAISE = 12;
  /** Clear space between the raised tool's tip and the page. */
  const GAP = 12;

  /** A tool's row height at full size, and the gap between rows. */
  const ROW = 44;
  const ROW_GAP = 6;
  /** Height kept for the padding (28 + 16), the Pen Lab/Settings buttons (36) and a gap above them. */
  const CHROME = 28 + 16 + 36 + 12;
  /** Below this the tools stop shrinking and the column scrolls instead. */
  const MIN_SCALE = 0.5;

  let width = $state(0);
  let height = $state(0);
  /** Shrink the tools to fit a narrow margin (the margin is at least 140 px), and so every
   *  pinned tool fits above the corner buttons when the column is out. */
  const scale = $derived.by(() => {
    const byWidth = width ? (width - GAP) / (TAIL + LENGTH + RAISE) : 1;
    const n = tools.length;
    const byHeight = height && n ? Math.max(MIN_SCALE, (height - CHROME - (n - 1) * ROW_GAP) / (n * ROW)) : 1;
    return Math.min(1, byWidth, byHeight);
  });
  const shown = $derived(open ? tools : tools.filter((t) => t.id === currentId));

  let timer: ReturnType<typeof setTimeout> | null = null;
  function cancelTuck() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }
  function enter() {
    cancelTuck();
    onopenchange(true);
  }
  function leave() {
    cancelTuck();
    if (!open) return;
    timer = setTimeout(() => {
      timer = null;
      onopenchange(false);
    }, tuckDelayMs);
  }
  $effect(() => cancelTuck);

  function click(t: MarginTool, e: MouseEvent) {
    if (t.id === currentId) {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      onreselect(t.id, { x: r.right, y: r.top + r.height / 2 });
      return;
    }
    cancelTuck();
    onpick(t.id);
    onopenchange(false);
  }

  // Esc tucks the margin away; captured first so it does not also reach the notebook's keys.
  $effect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      cancelTuck();
      onopenchange(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  // Keep focus where it was: a clicked button holding focus would take Space/Enter.
  const noFocus = (e: PointerEvent) => e.preventDefault();

  // The wheel scrolls the column when it overflows, instead of also moving the box.
  function wheel(e: WheelEvent) {
    const el = e.currentTarget as HTMLElement;
    if (el.scrollHeight > el.clientHeight) e.stopPropagation();
  }
</script>

<!-- Above the input surface, so taps here never reach the page's tap-to-move or panning. -->
<div
  class="tool-margin"
  class:open
  role="group"
  aria-label="Tools"
  data-tool-margin
  bind:clientWidth={width}
  bind:clientHeight={height}
  onpointerenter={enter}
  onpointerleave={leave}
  style:--s={scale}
>
  <div class="tools" onwheel={wheel}>
    {#each shown as t (t.id)}
      <button
        class="tool"
        class:current={t.id === currentId}
        style:height="{ROW * scale}px"
        title={t.name}
        aria-label={t.name}
        aria-pressed={t.id === currentId}
        onpointerdown={noFocus}
        onclick={(e) => click(t, e)}
        in:fly={{ x: -48, duration: 140 }}
        animate:flip={{ duration: 140 }}
      >
        <span class="icon" style:left="{TAIL * scale}px">
          <ToolIcon look={t.look} color={t.color} size={t.size} orientation="right" raised={t.id === currentId} />
        </span>
      </button>
    {/each}
  </div>

  <div class="corner">
    <button class="small" title="Library" aria-label="Library" onpointerdown={noFocus} onclick={onlibrary}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3.5" y="4" width="4" height="16" rx="1" fill="currentColor" opacity="0.55" />
        <rect x="9" y="4" width="4" height="16" rx="1" fill="currentColor" />
        <path d="M14.6 5.6l3.6-1 3.4 14.6-3.6 1z" fill="currentColor" opacity="0.8" />
      </svg>
    </button>
    <button class="small" title="Pen Lab" aria-label="Pen Lab" onpointerdown={noFocus} onclick={onlab}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 3h6M10 3v6.5L4.6 18.4A1.7 1.7 0 0 0 6.1 21h11.8a1.7 1.7 0 0 0 1.5-2.6L14 9.5V3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M7.2 15h9.6l2.1 3.6a1 1 0 0 1-.9 1.4H6a1 1 0 0 1-.9-1.4z" fill="currentColor" opacity="0.55" />
      </svg>
    </button>
    <button class="small" title="Settings" aria-label="Settings" onpointerdown={noFocus} onclick={onsettings}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <g fill="currentColor">
          {#each [0, 45, 90, 135] as a (a)}
            <rect x="10.4" y="2.2" width="3.2" height="19.6" rx="1" transform="rotate({a} 12 12)" />
          {/each}
          <circle cx="12" cy="12" r="7" />
        </g>
        <circle cx="12" cy="12" r="2.8" fill="var(--bg)" />
      </svg>
    </button>
  </div>
</div>

<style>
  .tool-margin {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 28px 0 16px;
    box-sizing: border-box;
    touch-action: none;
  }
  /* Scrolls when too many tools are pinned to fit even shrunk; the corner buttons stay put. */
  .tools {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    scrollbar-width: thin;
    /* Room for the last tool's shadow. */
    padding-bottom: 6px;
  }
  .tool {
    position: relative;
    display: block;
    width: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: none;
    overflow: visible;
    cursor: pointer;
    flex: none;
  }
  .icon {
    position: absolute;
    top: 0;
    width: 168px;
    height: 44px;
    transform-origin: 0 0;
    transform: scale(var(--s));
    filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.35));
    transition: transform 0.15s;
  }
  /* The others peek out a little under the pointer; the current one is already raised. */
  .tool:not(.current):hover .icon {
    transform: translateX(6px) scale(var(--s));
  }
  .corner {
    flex: none;
    display: flex;
    gap: 6px;
    padding-left: 12px;
  }
  .small {
    width: 36px;
    height: 36px;
    padding: 6px;
    border: 0;
    background: none;
    color: var(--muted);
    opacity: 0.35;
    transition: opacity 0.15s;
  }
  .open .small {
    opacity: 0.8;
  }
  .small:hover {
    opacity: 1;
  }
  .small svg {
    display: block;
    width: 24px;
    height: 24px;
  }
</style>
