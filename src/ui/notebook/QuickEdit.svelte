<script lang="ts">
  import { BUILTINS } from "../../pens/builtins";

  interface Props {
    kind: "pen" | "eraser";
    color?: string;
    size: number;
    recent: string[];
    onchange(c: { color?: string; size: number }): void;
    onclose(): void;
  }
  let { kind, color, size, recent, onchange, onclose }: Props = $props();

  const PEN_SIZE = { min: 0.5, max: 30, step: 0.1 };
  const ERASER_SIZE = { min: 2, max: 40, step: 0.5 };
  const BUILTIN_COLORS = [...new Set(BUILTINS.map((b) => b.color.toLowerCase()))];

  const range = $derived(kind === "pen" ? PEN_SIZE : ERASER_SIZE);
  const ink = $derived((color ?? "#1b2a4a").toLowerCase());
  const recentColors = $derived([...new Set(recent.map((c) => c.toLowerCase()))]);

  function setColor(c: string) {
    onchange({ color: c.toLowerCase(), size });
  }
  function setSize(v: number) {
    if (!Number.isFinite(v)) return;
    onchange(kind === "pen" ? { color: ink, size: v } : { size: v });
  }
  const label = (n: number) => String(Math.round(n * 10) / 10);

  let root: HTMLDivElement | undefined = $state();

  // Esc or a tap anywhere else closes it; taps on the tool margin or on a button that
  // opens it (data-popover-trigger) are theirs to handle, so a second click toggles it closed.
  $effect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      e.preventDefault();
      onclose();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t || root?.contains(t) || t.closest("[data-tool-margin], [data-popover-trigger]")) return;
      onclose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
    };
  });
</script>

<div class="quick-edit" bind:this={root} role="dialog" aria-label={kind === "pen" ? "Pen colour and size" : "Eraser size"}>
  {#if kind === "pen"}
    {#if recentColors.length}
      <div class="row" aria-label="Recent colours">
        {#each recentColors as c (c)}
          <button class="swatch" class:on={c === ink} style:background={c} title={c} aria-label={c} onclick={() => setColor(c)}></button>
        {/each}
      </div>
    {/if}
    <div class="row" aria-label="Pen colours">
      {#each BUILTIN_COLORS as c (c)}
        <button class="swatch" class:on={c === ink} style:background={c} title={c} aria-label={c} onclick={() => setColor(c)}></button>
      {/each}
      <label class="custom" title="Any colour">
        <input type="color" value={ink} oninput={(e) => setColor(e.currentTarget.value)} />
      </label>
    </div>
  {/if}

  <div class="size">
    <input
      type="range"
      min={range.min}
      max={range.max}
      step={range.step}
      value={size}
      aria-label={kind === "pen" ? "Size" : "Eraser radius"}
      oninput={(e) => setSize(Number(e.currentTarget.value))}
    />
    <span class="value">{label(size)}</span>
  </div>

  <svg class="sample" viewBox="0 0 220 {kind === 'pen' ? 56 : 88}" aria-hidden="true">
    {#if kind === "pen"}
      <path d="M14 34 C 44 8, 70 50, 104 28 S 164 12, 206 26" fill="none" stroke={ink} stroke-width={size} stroke-linecap="round" />
    {:else}
      <circle cx="110" cy="44" r={size} fill="none" stroke="#6b7280" stroke-width="1.5" />
    {/if}
  </svg>
</div>

<style>
  .quick-edit {
    width: 250px;
    box-sizing: border-box;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    color: var(--ink);
    touch-action: none;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .swatch {
    width: 22px;
    height: 22px;
    padding: 0;
    border: 1px solid rgba(0, 0, 0, 0.25);
    border-radius: 50%;
  }
  .swatch.on {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .custom {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    overflow: hidden;
    border: 1px solid var(--line);
    background: conic-gradient(#e44, #ee4, #4e4, #4ee, #44e, #e4e, #e44);
    cursor: pointer;
  }
  .custom input {
    opacity: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    cursor: pointer;
  }
  .size {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .size input {
    flex: 1;
    min-width: 0;
  }
  .value {
    width: 2.6em;
    text-align: right;
    font-size: 0.8rem;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .sample {
    display: block;
    width: 100%;
    height: auto;
    background: var(--paper);
    border-radius: 6px;
  }
</style>
