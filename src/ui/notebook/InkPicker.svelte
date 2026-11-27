<script lang="ts" module>
  /** HSV (h 0–360, s/v 0–1) ↔ "#rrggbb". */
  export function hsvToHex(h: number, s: number, v: number): string {
    const f = (n: number) => {
      const k = (n + h / 60) % 6;
      return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
    };
    return "#" + [f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, "0")).join("");
  }
  export function hexToHsv(hex: string): { h: number; s: number; v: number } {
    const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
  }
</script>

<script lang="ts">
  // Custom ink: a colour field and hue slider, a hex field, the named inks and the custom
  // inks used before. Named inks follow the theme; a custom colour looks the same in both.
  import { untrack } from "svelte";
  import { INK_NAMES, inkCss, inkLabel, isInkName, lowContrastOnPaper, resolveInk, type InkRef } from "../../ink/inks";
  import Button from "../kit/Button.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import Popover, { type Anchor } from "../kit/Popover.svelte";
  import type { Theme } from "../../styles/tokens";

  interface Props {
    anchor: Anchor;
    tool: string;
    current: InkRef;
    custom: string[];
    theme: Theme;
    onpick(ink: InkRef): void;
    onclose(): void;
  }
  let { anchor, tool, current, custom, theme, onpick, onclose }: Props = $props();

  const startHex = untrack(() => resolveInk(current, theme));
  let hsv = $state(hexToHsv(startHex));
  let chosen: InkRef = $state(untrack(() => current));
  let hexText = $state(startHex.slice(1).toUpperCase());

  const hex = $derived(isInkName(chosen) ? resolveInk(chosen, theme) : chosen);

  function setHsv(next: { h: number; s: number; v: number }) {
    hsv = next;
    chosen = hsvToHex(next.h, next.s, next.v) as InkRef;
    hexText = chosen.slice(1).toUpperCase();
  }
  function choose(ink: InkRef) {
    chosen = ink;
    const h = isInkName(ink) ? resolveInk(ink, theme) : ink;
    hsv = hexToHsv(h);
    hexText = h.slice(1).toUpperCase();
  }
  function typed(v: string) {
    hexText = v.replace(/[^0-9a-f]/gi, "").slice(0, 6).toUpperCase();
    if (hexText.length === 6) {
      chosen = `#${hexText.toLowerCase()}` as InkRef;
      hsv = hexToHsv(chosen);
    }
  }

  function drag(el: HTMLElement, e: PointerEvent, fn: (fx: number, fy: number) => void) {
    el.setPointerCapture(e.pointerId);
    const at = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      fn(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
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
  const fieldKey = (e: KeyboardEvent) => {
    const d = e.shiftKey ? 0.1 : 0.02;
    const m: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
    const step = m[e.key];
    if (!step) return;
    e.preventDefault();
    setHsv({ ...hsv, s: Math.min(1, Math.max(0, hsv.s + step[0])), v: Math.min(1, Math.max(0, hsv.v + step[1])) });
  };
  const named = INK_NAMES.filter((n) => n !== "highlight" || tool === "Highlighter");
</script>

<Popover {anchor} {onclose} label="Ink colour" placement="right" align="end" gap={12}>
  <div class="picker">
    <header>
      <h2>Ink colour <span>for {tool}</span></h2>
      <IconButton icon="close" label="Close" tone="bare" size={30} onclick={onclose} />
    </header>
    <div
      class="field"
      role="slider"
      tabindex="0"
      aria-label="Saturation and brightness"
      aria-valuetext="{Math.round(hsv.s * 100)}% saturation, {Math.round(hsv.v * 100)}% brightness"
      aria-valuenow={Math.round(hsv.v * 100)}
      style:--hue={hsv.h}
      onpointerdown={(e) => drag(e.currentTarget, e, (fx, fy) => setHsv({ ...hsv, s: fx, v: 1 - fy }))}
      onkeydown={fieldKey}
    >
      <i class="knob" style:left="{hsv.s * 100}%" style:top="{(1 - hsv.v) * 100}%" style:background={hex}></i>
    </div>
    <div
      class="hue"
      role="slider"
      tabindex="0"
      aria-label="Hue"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hsv.h)}
      onpointerdown={(e) => drag(e.currentTarget, e, (fx) => setHsv({ ...hsv, h: fx * 359.9 }))}
      onkeydown={(e) => {
        const d = e.key === "ArrowLeft" ? -5 : e.key === "ArrowRight" ? 5 : 0;
        if (!d) return;
        e.preventDefault();
        setHsv({ ...hsv, h: (hsv.h + d + 360) % 360 });
      }}
    >
      <i class="knob" style:left="{(hsv.h / 360) * 100}%"></i>
    </div>
    <div class="hexrow">
      <span class="chip" style:background={hex}></span>
      <label class="hex">
        <span>HEX</span>
        <input value={hexText} oninput={(e) => typed(e.currentTarget.value)} maxlength="6" spellcheck="false" aria-label="Hex colour" />
      </label>
    </div>
    <p class="note">
      {#if isInkName(chosen)}{inkLabel(chosen)} · shifts to stay readable in the dark theme{:else}Custom inks look the same in both themes{/if}
      {#if lowContrastOnPaper(chosen)}<br /><b>Low contrast on paper</b> · better for colouring than writing{/if}
    </p>
    <h3>Inks</h3>
    <div class="grid" role="radiogroup" aria-label="Inks">
      {#each named as n (n)}
        <button type="button" role="radio" aria-checked={chosen === n} aria-label={inkLabel(n)} title={inkLabel(n)} onclick={() => choose(n)}>
          <i style:background={inkCss(n)}></i>
        </button>
      {/each}
    </div>
    {#if custom.length}
      <h3>Your inks</h3>
      <div class="grid" role="radiogroup" aria-label="Your inks">
        {#each custom as c (c)}
          <button type="button" role="radio" aria-checked={chosen === c} aria-label={c.toUpperCase()} title={c.toUpperCase()} onclick={() => choose(c as InkRef)}>
            <i style:background={c}></i>
          </button>
        {/each}
      </div>
    {/if}
    <footer>
      <Button variant="quiet" onclick={onclose}>Cancel</Button>
      <Button variant="primary" icon="check" onclick={() => onpick(chosen)}>Use ink</Button>
    </footer>
  </div>
</Popover>

<style>
  .picker {
    width: 296px;
    padding: var(--space-4);
    display: grid;
    gap: var(--space-3);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h2 {
    margin: 0;
    font: 500 18px/24px var(--font-serif);
  }
  h2 span {
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
    margin-left: 4px;
  }
  .field {
    position: relative;
    height: 140px;
    border-radius: var(--radius-sm);
    background:
      linear-gradient(to top, #000, transparent),
      linear-gradient(to right, #fff, hsl(var(--hue) 100% 50%));
    cursor: crosshair;
    touch-action: none;
  }
  .hue {
    position: relative;
    height: 12px;
    border-radius: var(--radius-pill);
    background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
    cursor: pointer;
    touch-action: none;
  }
  .knob {
    position: absolute;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid #fff;
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .hue .knob {
    top: 50%;
    background: transparent;
  }
  .hexrow {
    display: flex;
    gap: var(--space-2);
  }
  .chip {
    width: 52px;
    height: 34px;
    border-radius: var(--radius-sm);
    box-shadow: inset 0 0 0 1px rgba(127, 127, 127, 0.3);
  }
  .hex {
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: 34px;
    padding: 0 var(--space-3);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
  }
  .hex span {
    font: 600 11px/14px var(--font-ui);
    letter-spacing: 0.08em;
    color: var(--ui-muted);
  }
  .hex input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: none;
    font: 500 14px/20px var(--font-mono);
  }
  .note {
    margin: 0;
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .note b {
    color: var(--oxblood);
    font-weight: 600;
  }
  h3 {
    margin: 0;
    font: 600 11px/14px var(--font-ui);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ui-muted);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 6px;
  }
  .grid button {
    appearance: none;
    border: 0;
    padding: 0;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: none;
    display: grid;
    place-items: center;
  }
  .grid i {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1px rgba(127, 127, 127, 0.3);
  }
  .grid button[aria-checked="true"] {
    box-shadow: inset 0 0 0 2px var(--ui-ink);
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    padding-top: var(--space-2);
    border-top: 1px solid var(--line);
  }
</style>
