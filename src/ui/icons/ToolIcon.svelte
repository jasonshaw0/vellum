<script lang="ts">
  import { sizeDotRadius, type PenLook } from "../../pens/look";

  interface Props {
    look: PenLook | "eraser" | "lasso";
    color?: string;
    size?: number;
    orientation: "up" | "right";
    raised?: boolean;
  }
  let { look, color = "#1b2a4a", size, orientation, raised = false }: Props = $props();

  const BODY = "#f7f5f0";
  const EDGE = "#b9b3a8";
  /** The eraser has no ink; its size dot (its radius) is a neutral grey. */
  const ERASER_DOT = "#4b5058";
  const inked = $derived(look !== "eraser" && look !== "lasso");
  const wide = $derived(look === "highlighter");
  const bx = $derived(wide ? 8 : 10);
  const bw = $derived(wide ? 28 : 24);
  const r = $derived(sizeDotRadius(size ?? 3));
  const eraserDot = $derived(look === "eraser" && size !== undefined);
  const right = $derived(orientation === "right");
  // Slide 12 px toward the tip.
  const shift = $derived(raised ? (right ? "translateX(12px)" : "translateY(-12px)") : "");
</script>

<svg
  class="tool-icon"
  viewBox={right ? "0 0 168 44" : "0 0 44 168"}
  width={right ? 168 : 44}
  height={right ? 44 : 168}
  style:transform={shift || null}
  aria-hidden="true"
>
  <g transform={right ? "translate(168 0) rotate(90)" : undefined}>
    <rect x={bx} y="56" width={bw} height="120" rx="4" fill={BODY} stroke={EDGE} />
    {#if inked}
      <rect x={bx} y="64" width={bw} height="9" fill={color} />
      <circle cx="22" cy="96" r="9.5" fill="#fff" stroke="#ddd" />
      <circle cx="22" cy="96" {r} fill={color} />
    {:else if eraserDot}
      <circle cx="22" cy="96" r="9.5" fill="#fff" stroke="#ddd" />
      <circle cx="22" cy="96" {r} fill={ERASER_DOT} />
    {/if}

    {#if look === "ballpoint"}
      <path d="M10 58 L34 58 L26 24 L18 24 Z" fill="#ebe7df" stroke={EDGE} />
      <path d="M18 24 L26 24 L22 10 Z" fill="#a9adb5" />
      <circle cx="22" cy="10" r="2.2" fill={color} />
    {:else if look === "fineliner"}
      <path d="M10 58 L34 58 L27 32 L17 32 Z" fill="#ebe7df" stroke={EDGE} />
      <rect x="19.5" y="14" width="5" height="18" fill="#9aa0a8" />
      <rect x="20.5" y="6" width="3" height="9" rx="1.5" fill={color} />
    {:else if look === "fountain"}
      <path d="M10 58 L34 58 L29 38 L15 38 Z" fill={color} />
      <path d="M15 38 L29 38 L22 4 Z" fill="#d8b24a" stroke="#a88626" />
      <line x1="22" y1="12" x2="22" y2="30" stroke="#7a5f16" stroke-width="1" />
      <circle cx="22" cy="30" r="1.6" fill="#7a5f16" />
    {:else if look === "brush"}
      <path d="M11 58 L33 58 L30 40 L14 40 Z" fill="#c4c8ce" stroke="#9aa0a8" />
      <path d="M14 40 C 14 26, 20 14, 22 2 C 24 14, 30 26, 30 40 Z" fill={color} />
    {:else if look === "pencil"}
      <path d="M10 58 L34 58 L22 12 Z" fill="#e8c48f" stroke="#c49a5c" />
      <path d="M18.3 26 L25.7 26 L22 12 Z" fill={color} />
    {:else if look === "marker"}
      <path d="M10 58 L34 58 L30 38 L14 38 Z" fill="#c4c8ce" stroke="#9aa0a8" />
      <path d="M16 38 L28 38 L28 20 L16 30 Z" fill={color} />
    {:else if look === "highlighter"}
      <path d="M8 58 L36 58 L32 36 L12 36 Z" fill="#d9dde2" stroke="#9aa0a8" />
      <path d="M13 36 L31 36 L31 16 L13 28 Z" fill={color} opacity="0.85" />
    {:else if look === "eraser"}
      <rect x="10" y="18" width="24" height="42" rx="6" fill="#f0a9a3" stroke="#c97c75" />
      <rect x="10" y="44" width="24" height="16" fill="#cfd3d8" stroke="#9aa0a8" />
    {:else if look === "lasso"}
      <path d="M10 58 L34 58 L28 34 L16 34 Z" fill="#ebe7df" stroke={EDGE} />
      <ellipse cx="22" cy="20" rx="13" ry="9" fill="none" stroke="#3b5bab" stroke-width="2" stroke-dasharray="4 3" />
      <path d="M22 29 q-2 4 1 6" fill="none" stroke="#3b5bab" stroke-width="2" />
    {/if}
  </g>
</svg>

<style>
  .tool-icon {
    display: block;
    overflow: visible;
    transition: transform 0.15s;
  }
</style>
