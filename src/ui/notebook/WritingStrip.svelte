<script lang="ts">
  // The frame around the magnified writing lane: rounded paper with a brass top edge and a
  // ruler, the line and zoom readouts top-left, the advance button bottom-right. The lane's
  // ink is a canvas underneath (SheetView); only these controls take the pen here.
  import Icon from "../kit/Icon.svelte";
  import Keycap from "../kit/Keycap.svelte";
  import Pill from "../kit/Pill.svelte";
  import ZoomStepper from "../kit/ZoomStepper.svelte";

  interface Props {
    line: number;
    zoom: number;
    onzoom(z: number): void;
    onadvance(): void;
    advanceKey: string;
  }
  let { line, zoom, onzoom, onadvance, advanceKey }: Props = $props();
</script>

<section class="strip" aria-label="Writing strip">
  <div class="edge" aria-hidden="true"></div>
  <div class="fade" aria-hidden="true"></div>
  <div class="ruler" aria-hidden="true"></div>
  <div class="controls">
    <Pill>Line {line}</Pill>
    <ZoomStepper value={Math.round(zoom * 10) / 10} min={1} max={8} onchange={onzoom} />
  </div>
  <div class="advance">
    <button type="button" class="next" aria-label="Next segment ({advanceKey})" title="Next segment ({advanceKey})" onclick={onadvance}>
      <Icon name="chevron-right" size={22} />
    </button>
    <Keycap wide>{advanceKey}</Keycap>
  </div>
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
    height: 26px;
    background: linear-gradient(to bottom, color-mix(in srgb, var(--brass) 45%, transparent) 0 2px, color-mix(in srgb, var(--desk) 40%, transparent) 2px, transparent);
  }
  .fade {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    width: 64px;
    background: linear-gradient(to right, transparent, var(--paper));
  }
  .ruler {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 10px;
    background-image:
      linear-gradient(to right, var(--line) 1px, transparent 1px),
      linear-gradient(to right, var(--line) 1px, transparent 1px);
    background-size: 128px 10px, 32px 5px;
    background-position: 0 0, 0 5px;
    background-repeat: repeat-x;
  }
  .controls {
    position: absolute;
    top: 12px;
    left: 16px;
    display: flex;
    gap: var(--space-2);
    pointer-events: auto;
  }
  .controls :global(.vl-pill),
  .controls :global(.vl-stepper) {
    height: 28px;
  }
  .advance {
    position: absolute;
    right: 32px;
    top: 50%;
    transform: translateY(-50%);
    display: grid;
    justify-items: center;
    gap: var(--space-2);
    pointer-events: auto;
  }
  .next {
    appearance: none;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    border: 1px solid var(--line);
    background: var(--paper);
    color: var(--ui-ink);
    box-shadow: var(--shadow-pop);
    display: grid;
    place-items: center;
  }
  .next:hover {
    background: var(--paper-shade);
  }
</style>
