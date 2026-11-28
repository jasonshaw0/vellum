<script lang="ts" module>
  import { CalcPad } from "../../calc/pad.svelte";
  /** One pad for the whole session: closing the calculator keeps what was written. */
  const pad = new CalcPad();
</script>

<script lang="ts">
  // The handwriting calculator: a ruled pad in a floating panel (drag it by its header,
  // resize it from its corner). Write one expression per line and press Solve: the rows are
  // read by Gemini and worked out by SymPy, and each answer appears at the end of its line,
  // typeset. Earlier lines carry over (a = 2, then a + 1 =).
  import katex from "katex";
  import "katex/dist/katex.min.css";
  import { onMount } from "svelte";
  import { warmEngine } from "../../calc/engine";
  import { groupRows, PAD_TOP, ROW_PITCH, rowKey } from "../../calc/rows";
  import { attachPenCapture } from "../../input/capture";
  import { paintPrepared, paintStrokes } from "../../render/prepared";
  import type { Theme } from "../../styles/tokens";
  import { COLORS } from "../../styles/tokens";
  import { gestureRouter } from "../../view/gesture";
  import Icon from "../kit/Icon.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import { overlays } from "../overlay/stack.svelte";
  import { load, save } from "../storage";

  let { theme, onclose }: { theme: Theme; onclose(): void } = $props();

  const BOX_KEY = "vellum.calc.box";
  type Box = { x: number; y: number; w: number; h: number };
  function initialBox(): Box {
    try {
      const b = JSON.parse(load(BOX_KEY) ?? "null") as Box | null;
      if (b && [b.x, b.y, b.w, b.h].every(Number.isFinite)) return fit(b);
    } catch {
      // the default place
    }
    return fit({ x: window.innerWidth - 640, y: 90, w: 560, h: 440 });
  }
  /** Keeps the panel on screen. */
  function fit(b: Box): Box {
    const w = Math.min(Math.max(360, b.w), window.innerWidth - 16);
    const h = Math.min(Math.max(260, b.h), window.innerHeight - 16);
    return { w, h, x: Math.min(Math.max(8, b.x), window.innerWidth - w - 8), y: Math.min(Math.max(8, b.y), window.innerHeight - h - 8) };
  }
  let box: Box = $state(initialBox());
  const remember = () => save(BOX_KEY, JSON.stringify(box));

  let panel: HTMLElement;
  let sheet: HTMLElement;
  let canvas: HTMLCanvasElement;
  let sheetW = $state(0);
  let sheetH = $state(0);
  let scrollTop = $state(0);
  /** The pad is as tall as its ink needs plus room to write more. */
  const padRows = $derived(Math.max(Math.floor((sheetH - PAD_TOP - 8) / ROW_PITCH), lastRow() + 3));
  function lastRow(): number {
    const rows = groupRows(pad.strokes);
    return rows.length ? rows[rows.length - 1]!.row : 0;
  }
  const padH = $derived(Math.max(sheetH, PAD_TOP + padRows * ROW_PITCH + 8));

  $effect(() => {
    pad.ink = theme === "dark" ? COLORS.dark["ui-ink"] : "carbon";
  });

  // ---------- drawing the pad ----------
  $effect(() => {
    void [pad.strokes, pad.live, pad.erasing, sheetW, padH, theme];
    draw();
  });
  function draw() {
    if (!canvas || !sheetW) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(sheetW * dpr);
    canvas.height = Math.round(padH * dpr);
    canvas.style.width = `${sheetW}px`;
    canvas.style.height = `${padH}px`;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, sheetW, padH);
    const C = COLORS[theme];
    ctx.strokeStyle = C.rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let r = 1; r <= padRows; r++) {
      const y = Math.round(PAD_TOP + r * ROW_PITCH) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(sheetW, y);
    }
    ctx.stroke();
    paintStrokes(ctx, pad.prepared, theme, pad.erasing);
    if (pad.live) paintPrepared(ctx, pad.live, theme);
  }

  // ---------- pen input ----------
  onMount(() => {
    warmEngine();
    const router = gestureRouter(() => pad.tool, {
      start: (_t, s) => pad.start(s),
      move: (_t, s) => pad.move(s),
      end: () => pad.end(),
    });
    const toPad = (cx: number, cy: number) => {
      const r = canvas.getBoundingClientRect();
      return { x: cx - r.left, y: cy - r.top };
    };
    const detach = attachPenCapture(canvas, toPad, router);
    // Not modal: the notebook stays writable beside it; Esc still closes it.
    const off = overlays.push(onclose, { modal: false });
    const ro = new ResizeObserver(() => {
      sheetW = sheet.clientWidth;
      sheetH = sheet.clientHeight;
    });
    ro.observe(sheet);
    return () => {
      router.abort();
      detach();
      off();
      ro.disconnect();
    };
  });

  // ---------- moving and resizing ----------
  function drag(e: PointerEvent, mode: "move" | "resize") {
    if (e.button !== 0 || (mode === "move" && (e.target as Element).closest("button"))) return;
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY, b0 = { ...box };
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      box = fit(mode === "move" ? { ...b0, x: b0.x + dx, y: b0.y + dy } : { ...b0, w: b0.w + dx, h: b0.h + dy });
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      remember();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  // ---------- results ----------
  const tex = (s: string) => katex.renderToString(s, { throwOnError: false, displayMode: false, output: "html" });
  const rows = $derived(groupRows(pad.strokes).map((r) => ({ ...r, key: rowKey(r.strokes), right: Math.max(...r.strokes.flatMap((s) => s.raw.map((q) => q.x))) })));
  const shown = $derived(rows.map((r) => ({ r, res: pad.resultFor(r.row, r.key) })).filter((x) => x.res !== null));

  function onKey(e: KeyboardEvent) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      void pad.solve();
    } else if (e.key.toLowerCase() === "z" && e.ctrlKey) {
      e.preventDefault();
      if (e.shiftKey) pad.redo();
      else pad.undo();
    } else if (e.key.toLowerCase() === "y" && e.ctrlKey) {
      e.preventDefault();
      pad.redo();
    }
    e.stopPropagation();
  }
  const busy = $derived(pad.status !== "idle");
  const statusText = $derived(pad.status === "reading" ? "Reading…" : pad.status === "solving" ? "Working it out…" : "");
</script>

<div
  class="calc"
  role="dialog"
  aria-label="Calculator"
  tabindex="-1"
  bind:this={panel}
  style:left="{box.x}px"
  style:top="{box.y}px"
  style:width="{box.w}px"
  style:height="{box.h}px"
  onkeydown={onKey}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header onpointerdown={(e) => drag(e, "move")}>
    <h2>Calculator</h2>
    <span class="status" aria-live="polite">{statusText}</span>
    <div class="tools">
      <IconButton icon="pen" label="Write" tone="bare" size={30} pressed={pad.tool === "pen"} onclick={() => (pad.tool = "pen")} />
      <IconButton icon="eraser" label="Erase" tone="bare" size={30} pressed={pad.tool === "eraser"} onclick={() => (pad.tool = "eraser")} />
      <IconButton icon="undo" label="Undo (Ctrl+Z)" tone="bare" size={30} onclick={() => pad.undo()} />
      <IconButton icon="trash" label="Clear the pad" tone="bare" size={30} disabled={!pad.strokes.length} onclick={() => pad.clear()} />
      <span class="vl-divider-v" aria-hidden="true"></span>
      <IconButton icon="close" label="Close (Esc)" tone="bare" size={30} onclick={onclose} />
    </div>
  </header>

  <div class="sheet" bind:this={sheet} onscroll={() => (scrollTop = sheet.scrollTop)}>
    <div class="paper" style:height="{padH}px">
      <canvas bind:this={canvas} class:erase={pad.tool === "eraser"}></canvas>
      {#each shown as { r, res } (r.key)}
        {@const out = res!.result}
        <div class="answer" style:top="{PAD_TOP + r.row * ROW_PITCH}px" style:left="{Math.min(r.right + 14, sheetW - 40)}px" title={res!.line.latex ? `Read as: ${res!.line.latex}` : ""}>
          {#if out.error}
            <span class="err">{out.error}</span>
          {:else if out.exact}
            <span class="exact">{@html tex(`${res!.line.kind === "solve" ? "\\Rightarrow\\ " : "= "}${out.exact}`)}</span>
            {#if out.numeric}<span class="num">{@html tex(`\\approx ${out.numeric}`)}</span>{/if}
          {:else if out.done}
            <span class="ok" aria-label="Taken in"><Icon name="check" size={14} /></span>
          {/if}
        </div>
      {/each}
      {#if !pad.strokes.length}
        <p class="empty" style:top="{PAD_TOP + 18}px">Write one expression per line, e.g. <i>a = 2</i>, then <i>a + 1 =</i>, and press Solve.</p>
      {/if}
    </div>
  </div>

  <footer>
    {#if pad.error}<p class="problem" role="alert"><Icon name="alert" size={14} />{pad.error}</p>{:else}<span></span>{/if}
    <button type="button" class="solve" disabled={busy || !pad.strokes.length} onclick={() => void pad.solve()}>
      {busy ? statusText : "Solve"}
    </button>
  </footer>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <span class="resize" title="Drag to resize" onpointerdown={(e) => drag(e, "resize")}></span>
</div>

<style>
  .calc {
    position: fixed;
    z-index: 40;
    display: grid;
    grid-template-rows: auto 1fr auto;
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 14px;
    box-shadow:
      0 2px 6px rgba(0, 0, 0, 0.08),
      0 18px 40px rgba(0, 0, 0, 0.18);
    overflow: hidden;
    outline: none;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 8px 8px 18px;
    border-bottom: 1px solid var(--line);
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  header:active {
    cursor: grabbing;
  }
  h2 {
    margin: 0;
    font: 400 20px/24px var(--font-serif);
    color: var(--ui-ink);
  }
  .status {
    flex: 1;
    font: 400 12px/16px var(--font-ui);
    color: var(--ui-muted);
  }
  .tools {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .tools :global(.vl-divider-v) {
    height: 18px;
    margin: 0 4px;
  }
  .sheet {
    position: relative;
    overflow-y: auto;
    overflow-x: hidden;
  }
  .paper {
    position: relative;
  }
  canvas {
    display: block;
    touch-action: none;
    cursor: crosshair;
  }
  canvas.erase {
    cursor: cell;
  }
  .answer {
    position: absolute;
    height: 76px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding-right: 12px;
    pointer-events: auto;
    white-space: nowrap;
    color: var(--oxblood);
    font-size: 19px;
  }
  .exact :global(.katex) {
    font-size: 1.15em;
  }
  .num {
    color: var(--ui-muted);
    font-size: 15px;
  }
  .err {
    font: 400 13px/17px var(--font-ui);
    color: var(--oxblood);
    white-space: normal;
    max-width: 240px;
  }
  .ok {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--oxblood-soft);
    color: var(--oxblood);
  }
  .empty {
    position: absolute;
    left: 18px;
    right: 18px;
    margin: 0;
    font: 400 13px/18px var(--font-ui);
    color: var(--ui-muted);
    pointer-events: none;
  }
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 12px 8px 18px;
    border-top: 1px solid var(--line);
  }
  .problem {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font: 400 12px/16px var(--font-ui);
    color: var(--oxblood);
  }
  .solve {
    appearance: none;
    flex: none;
    min-width: 96px;
    height: 34px;
    padding: 0 18px;
    border: 0;
    border-radius: var(--radius-pill);
    background: var(--oxblood);
    color: var(--on-oxblood);
    font: 600 14px/18px var(--font-ui);
  }
  .solve:hover:not(:disabled) {
    filter: brightness(1.08);
  }
  .solve:disabled {
    opacity: 0.55;
  }
  .resize {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 18px;
    height: 18px;
    cursor: nwse-resize;
    touch-action: none;
    background: linear-gradient(135deg, transparent 50%, var(--line-strong) 50%, var(--line-strong) 58%, transparent 58%, transparent 70%, var(--line-strong) 70%, var(--line-strong) 78%, transparent 78%);
  }
</style>
