<script lang="ts" module>
  export interface Anchor {
    x: number;
    y: number;
    w: number;
    h: number;
  }
  /** The screen rect of an element, for anchoring a popover to it. */
  export function anchorOf(el: Element): Anchor {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  }
</script>

<script lang="ts">
  // A floating paper panel next to an anchor. Closes on Esc (overlay stack) and on a
  // pointer press outside it. Placement flips to stay on screen.
  import { onMount, type Snippet } from "svelte";
  import { overlays } from "../overlay/stack.svelte";

  let {
    anchor,
    onclose,
    placement = "below",
    align = "end",
    gap = 8,
    label,
    modal = true,
    closeOutside = true,
    children,
  }: {
    anchor: Anchor;
    onclose: () => void;
    placement?: "below" | "above" | "right" | "left";
    align?: "start" | "center" | "end";
    gap?: number;
    label: string;
    modal?: boolean;
    /** False: a press outside leaves it open (a panel beside what the pen is working on). */
    closeOutside?: boolean;
    children: Snippet;
  } = $props();

  let el: HTMLElement;
  let pos = $state({ left: -9999, top: -9999 });

  function place() {
    const w = el.offsetWidth, h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight, m = 8;
    const a = anchor;
    let p = placement;
    if (p === "below" && a.y + a.h + gap + h > vh - m && a.y - gap - h > m) p = "above";
    else if (p === "above" && a.y - gap - h < m) p = "below";
    else if (p === "right" && a.x + a.w + gap + w > vw - m) p = "left";
    else if (p === "left" && a.x - gap - w < m) p = "right";
    let left: number, top: number;
    if (p === "below" || p === "above") {
      top = p === "below" ? a.y + a.h + gap : a.y - gap - h;
      left = align === "start" ? a.x : align === "center" ? a.x + a.w / 2 - w / 2 : a.x + a.w - w;
    } else {
      left = p === "right" ? a.x + a.w + gap : a.x - gap - w;
      top = align === "start" ? a.y : align === "center" ? a.y + a.h / 2 - h / 2 : a.y + a.h - h;
    }
    pos = { left: Math.max(m, Math.min(vw - w - m, left)), top: Math.max(m, Math.min(vh - h - m, top)) };
  }

  // Follows its anchor when that moves (and places it the first time).
  $effect(() => place());

  onMount(() => {
    const remove = overlays.push(() => onclose(), { modal });
    const outside = (e: PointerEvent) => {
      // A press in another floating panel (a submenu, a picker) is not "outside".
      if (!el.contains(e.target as Node) && !(e.target as Element).closest?.(".popover")) onclose();
    };
    // Registered after the click that opened us has finished.
    const t = setTimeout(() => closeOutside && window.addEventListener("pointerdown", outside, true));
    const ro = new ResizeObserver(place);
    ro.observe(el);
    window.addEventListener("resize", place);
    return () => {
      remove();
      clearTimeout(t);
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", place);
      ro.disconnect();
    };
  });
</script>

<div bind:this={el} class="popover" role="dialog" aria-label={label} style="left:{pos.left}px;top:{pos.top}px">
  {@render children()}
</div>

<style>
  .popover {
    position: fixed;
    z-index: 50;
    background: var(--paper);
    color: var(--ui-ink);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-pop);
    animation: pop 0.14s ease-out;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }
</style>
