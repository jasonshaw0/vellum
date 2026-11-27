<script lang="ts">
  // The frame around the magnified writing lane: rounded paper with a brass top edge and a
  // ruler, a grip on the top edge to make it taller or shorter, the line and zoom readouts,
  // and a small advance button. The lane's ink is a canvas underneath (SheetView); only these
  // controls take the pen here.
  import Icon from "../kit/Icon.svelte";

  interface Props {
    line: number;
    zoom: number;
    onzoom(z: number): void;
    onadvance(): void;
    advanceKey: string;
    /** Dragging the top edge: how far the pointer moved since the press (screen px; up is negative). */
    onresize(dy: number, done: boolean): void;
  }
  let { line, zoom, onzoom, onadvance, advanceKey, onresize }: Props = $props();
  const z = $derived(Math.round(zoom * 10) / 10);
  const set = (v: number) => onzoom(Math.min(8, Math.max(1, Math.round(v * 10) / 10)));

  function grip(e: PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    const move = (ev: PointerEvent) => onresize(ev.clientY - y0, false);
    const up = (ev: PointerEvent) => {
      onresize(ev.clientY - y0, true);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }
</script>

<section class="strip" aria-label="Writing strip">
  <div class="edge" aria-hidden="true"></div>
  <div class="fade" aria-hidden="true"></div>
  <div class="ruler" aria-hidden="true"></div>
  <span class="grip" role="separator" aria-orientation="horizontal" aria-label="Strip height" title="Drag to resize the strip" onpointerdown={grip}><i></i></span>
  <div class="controls">
    <span class="chip tabular">Line {line}</span>
    <span class="chip zoom" role="group" aria-label="Magnification">
      <button type="button" aria-label="Magnify less" title="Magnify less" disabled={z <= 1} onclick={() => set(z - 0.2)}><Icon name="minus" size={12} /></button>
      <output class="tabular">{z.toFixed(1)}×</output>
      <button type="button" aria-label="Magnify more" title="Magnify more" disabled={z >= 8} onclick={() => set(z + 0.2)}><Icon name="plus" size={12} /></button>
    </span>
  </div>
  <button type="button" class="next" aria-label="Next segment ({advanceKey})" title="Next segment ({advanceKey})" onclick={onadvance}>
    <Icon name="chevron-right" size={16} />
  </button>
</section>

<style>
  .strip {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: var(--radius-lg);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-page);
    overflow: hidden;
    pointer-events: none;
  }
  .edge {
    position: absolute;
    inset: 0 0 auto 0;
    height: 22px;
    background: linear-gradient(to bottom, color-mix(in srgb, var(--brass) 45%, transparent) 0 2px, color-mix(in srgb, var(--desk) 35%, transparent) 2px, transparent);
  }
  .fade {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    width: 56px;
    background: linear-gradient(to right, transparent, var(--paper));
  }
  .ruler {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 8px;
    background-image:
      linear-gradient(to right, var(--line) 1px, transparent 1px),
      linear-gradient(to right, var(--line) 1px, transparent 1px);
    background-size: 128px 8px, 32px 4px;
    background-position: 0 0, 0 4px;
    background-repeat: repeat-x;
  }
  .grip {
    position: absolute;
    left: 50%;
    top: 0;
    transform: translateX(-50%);
    width: 96px;
    height: 14px;
    display: grid;
    place-items: center;
    cursor: ns-resize;
    pointer-events: auto;
    touch-action: none;
  }
  .grip i {
    width: 40px;
    height: 4px;
    border-radius: var(--radius-pill);
    background: var(--line-strong);
    opacity: 0.6;
  }
  .grip:hover i {
    opacity: 1;
  }
  .controls {
    position: absolute;
    top: 10px;
    left: 12px;
    display: flex;
    gap: 6px;
    pointer-events: auto;
  }
  .chip {
    display: inline-flex;
    align-items: center;
    height: 24px;
    padding: 0 10px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--line);
    background: var(--paper);
    color: var(--ui-muted);
    font: 500 12px/16px var(--font-ui);
  }
  .zoom {
    padding: 0 2px;
    gap: 2px;
    color: var(--ui-ink);
  }
  .zoom button {
    appearance: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--ui-muted);
  }
  .zoom button:hover:not(:disabled) {
    background: var(--paper-shade);
    color: var(--ui-ink);
  }
  .zoom button:disabled {
    opacity: 0.4;
  }
  .zoom output {
    min-width: 34px;
    text-align: center;
  }
  .next {
    position: absolute;
    right: 12px;
    bottom: 14px;
    appearance: none;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 50%;
    border: 1px solid var(--line);
    background: var(--paper);
    color: var(--ui-muted);
    display: grid;
    place-items: center;
    pointer-events: auto;
  }
  .next:hover {
    background: var(--paper-shade);
    color: var(--ui-ink);
  }
</style>
