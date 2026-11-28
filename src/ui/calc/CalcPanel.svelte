<script lang="ts" module>
  import { CalcSession } from "../../calc/session.svelte";
  /** One pad for the whole session: closing the calculator keeps what was written. */
  const session = new CalcSession();
</script>

<script lang="ts">
  // The handwriting calculator: a dotted pad in a floating panel (drag it by its header,
  // resize it from its corner). It is written on like the page: the tool in hand from the
  // case (pens, shapes, eraser, lasso), the same keys, pan with the pan key, scroll and pinch
  // to move and zoom. Write maths, press Solve: each line is read by Gemini and worked out by
  // SymPy, and the answer appears at the end of its line, typeset. Earlier lines carry over
  // (a = 2, then a + 1 =).
  import katex from "katex";
  import "katex/dist/katex.min.css";
  import { onMount, untrack } from "svelte";
  import { warmEngine } from "../../calc/engine";
  import { attachPenCapture } from "../../input/capture";
  import type { ActionId } from "../../keys/actions";
  import { heldFromPointer, matches } from "../../keys/binding";
  import type { PresetStore } from "../../pens/store";
  import { COLORS, FONTS, type Theme } from "../../styles/tokens";
  import { resolveKey } from "../../view/keys";
  import { pageToScreen } from "../../view/mapper";
  import Icon from "../kit/Icon.svelte";
  import IconButton from "../kit/IconButton.svelte";
  import { NotebookController } from "../notebook/controller.svelte";
  import { paintNib, paintSelection, paintTools, type OverlayState } from "../notebook/overlays";
  import SheetView, { type SheetPaint } from "../notebook/SheetView.svelte";
  import { overlays } from "../overlay/stack.svelte";
  import type { SettingsStore } from "../settings/store.svelte";
  import { load, save } from "../storage";

  let { theme, settings, pens, onclose }: { theme: Theme; settings: SettingsStore; pens: PresetStore; onclose(): void } = $props();

  // ---------- the panel's place ----------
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

  // ---------- the pad, written on like the page ----------
  /** The pad keeps its own zoom and place (it starts zoomed in: the page is wide for a panel). */
  const storage = {
    load: (k: string) => load(`vellum.calc:${k}`) ?? (k === "vellum.view.pageZoom" ? "2" : null),
    save: (k: string, v: string) => void save(`vellum.calc:${k}`, v),
  };
  const ctl = new NotebookController({
    doc: session.doc,
    readonly: false,
    settings: untrack(() => settings),
    pens: untrack(() => pens),
    storage,
    changed: () => {},
    open: () => {},
    viewport: { w: window.innerWidth, h: window.innerHeight },
    embedded: true,
  });

  const s = $derived(settings.current);
  const C = $derived(COLORS[theme]);
  const keys = $derived(s.keys);
  /** About one line of handwriting, in page units: the dot spacing. */
  const unit = $derived(s.paper.pitch);

  const paint: SheetPaint = $derived({
    theme,
    spec: { pattern: "dots", pitch: s.paper.pitch, marginLine: false, lineStrength: s.paper.lineStrength },
    colors: {
      paper: s.paper.paperColor === "auto" ? C.paper : s.paper.paperColor,
      rule: s.paper.lineColor === "auto" ? C.rule : s.paper.lineColor,
      margin: C["rule-margin"],
      eyebrow: C.oxblood,
      folio: C["ui-muted"],
    },
    header: null,
    scale: 1,
    fonts: { ui: FONTS.ui, serif: FONTS.serif },
  });
  const overlayState: OverlayState = $derived({
    theme,
    paper: paint.colors.paper,
    hoverOn: ctl.hoverScreen ? "page" : null,
    stripGuide: false,
    box: ctl.box,
    hover: ctl.penWriting ? ctl.hover : null,
    tool: ctl.tool,
    eraserRadius: ctl.eraserRadius,
    lassoPath: ctl.lassoPath,
    drag: ctl.drag,
    frame: ctl.selectionFrame,
    moving: ctl.drag ? ctl.prepared.filter((x) => ctl.liveSelection.includes(x.id)) : [],
    pitch: ctl.pitch,
    advanceZone: 0,
    handles: ctl.handles,
    cursor: s.appearance.cursor,
  });
  const overlay = $derived.by(() => {
    const o = overlayState;
    return (ctx: CanvasRenderingContext2D, v: Parameters<typeof paintTools>[1]) => {
      paintNib(ctx, v, o);
      paintTools(ctx, v, o);
      paintSelection(ctx, v, o);
    };
  });
  const view = $derived({ ...ctl.pageT, rect: { ...ctl.pageT.rect, x: 0, y: 0 } });
  /** Dots from the very top: the pad has no header margin. */
  const padSheet = $derived({ ...ctl.bounds, ruleTop: ctl.bounds.top });

  let panel: HTMLElement;
  let surface: HTMLElement;
  let area: HTMLElement;
  function syncFrame() {
    if (!area) return;
    const r = area.getBoundingClientRect();
    ctl.setFrame({ x: r.left, y: r.top, w: Math.max(1, r.width), h: Math.max(1, r.height) });
  }
  $effect(() => {
    void [box.x, box.y, box.w, box.h];
    queueMicrotask(syncFrame);
  });

  onMount(() => {
    warmEngine();
    syncFrame();
    const ro = new ResizeObserver(syncFrame);
    ro.observe(area);
    const el = surface;
    const syncPan = (e: PointerEvent) => {
      ctl.shiftHeld = e.shiftKey;
      for (const b of keys.pan) {
        const held = heldFromPointer(b, e);
        if (held !== null) {
          ctl.panHeld = held;
          return;
        }
      }
    };
    const onHover = (e: PointerEvent) => {
      syncPan(e);
      if (e.pointerType !== "touch") ctl.hoverScreen = { x: e.clientX, y: e.clientY };
    };
    const onLeave = () => (ctl.hoverScreen = null);
    // Keys go to the pad while it has the pen.
    const onDown = (e: PointerEvent) => {
      syncPan(e);
      panel.focus({ preventScroll: true });
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      ctl.wheel(e);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onHover);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("wheel", onWheel, { passive: false });
    const detach = attachPenCapture(el, (x, y) => ctl.toPage(x, y), ctl.router, (x, y) => ctl.accept(x, y));
    // Not modal: the notebook stays writable beside it; Esc still closes it.
    const off = overlays.push(onclose, { modal: false });
    window.addEventListener("resize", syncFrame);
    return () => {
      ctl.router.abort();
      detach();
      off();
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onHover);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("wheel", onWheel);
      window.removeEventListener("resize", syncFrame);
    };
  });

  // ---------- keys: the page's own, for the pad ----------
  /** What the page's keys do on the pad (strip, Focus and app keys stay with the page). */
  const PAD_KEYS = new Set<ActionId>([
    "undo", "redo", "eraser", "lasso", "applyPen", "deleteSelection",
    "slot1", "slot2", "slot3", "slot4", "slot5", "slot6", "slot7", "slot8", "slot9",
    "sizeUp", "sizeDown", "size1", "size2", "size3", "size4", "size5",
    "zoomIn", "zoomOut", "moveLeft", "moveRight", "moveUp", "moveDown",
  ]);
  const keyInput = (e: KeyboardEvent) => ({
    key: e.key,
    ctrlKey: e.ctrlKey,
    shiftKey: e.shiftKey,
    altKey: e.altKey,
    metaKey: e.metaKey,
    targetTag: (e.target as Element | null)?.tagName,
    targetType: (e.target as HTMLInputElement | null)?.type,
  });
  function onKey(e: KeyboardEvent) {
    if (e.key === "Shift") ctl.shiftHeld = true;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      void solve();
      return;
    }
    const a = resolveKey(keys, keyInput(e));
    if (a === "pan") {
      ctl.panHeld = true;
      e.preventDefault();
      e.stopPropagation();
    } else if (a && a !== "escape" && PAD_KEYS.has(a)) {
      ctl.run(a);
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function onKeyUp(e: KeyboardEvent) {
    if (e.key === "Shift") ctl.shiftHeld = false;
    if (keys.pan.some((b) => matches(b, keyInput(e)))) ctl.panHeld = false;
  }

  // ---------- moving and resizing the panel ----------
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

  // ---------- solving and answers ----------
  const solve = () => session.solve(unit);
  const tex = (t: string) => katex.renderToString(t, { throwOnError: false, displayMode: false, output: "html" });
  /** Answers whose line is still as it was solved, placed after their line. */
  const shown = $derived.by(() => {
    void ctl.docVersion;
    const live = new Set(session.lines(unit).map((l) => l.key));
    return session.answers
      .filter((a) => live.has(a.key))
      .map((a) => ({ a, at: pageToScreen(view, { x: a.box.maxX, y: (a.box.minY + a.box.maxY) / 2 }) }));
  });
  /** Answers are sized to the writing at the current zoom. */
  const answerSize = $derived(Math.min(30, Math.max(13, 0.55 * unit * view.scale)));
  const busy = $derived(session.status !== "idle");
  const statusText = $derived(session.status === "reading" ? "Reading…" : session.status === "solving" ? "Working it out…" : "");
  const empty = $derived.by(() => {
    void ctl.docVersion;
    return session.doc.strokes.length === 0;
  });
</script>

<!-- The pad takes the page's keys while it has the pen (a drawing surface with its own keys). -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="calc"
  role="application"
  aria-label="Calculator"
  tabindex="-1"
  bind:this={panel}
  style:left="{box.x}px"
  style:top="{box.y}px"
  style:width="{box.w}px"
  style:height="{box.h}px"
  onkeydown={onKey}
  onkeyup={onKeyUp}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header onpointerdown={(e) => drag(e, "move")}>
    <h2>Calculator</h2>
    <span class="status" aria-live="polite">{statusText}</span>
    <div class="tools">
      <IconButton icon="undo" label="Undo (Ctrl+Z)" tone="bare" size={30} onclick={() => ctl.run("undo")} />
      <IconButton icon="redo" label="Redo (Ctrl+Y)" tone="bare" size={30} onclick={() => ctl.run("redo")} />
      <IconButton icon="trash" label="Clear the pad" tone="bare" size={30} disabled={empty} onclick={() => ctl.clearSheet()} />
      <span class="vl-divider-v" aria-hidden="true"></span>
      <IconButton icon="close" label="Close (Esc)" tone="bare" size={30} onclick={onclose} />
    </div>
  </header>

  <div class="area" bind:this={area}>
    <SheetView {view} sheet={padSheet} prepared={ctl.prepared} version={ctl.docVersion} {paint} live={ctl.live} fade={ctl.fade} selectionColor={C.oxblood} {overlay} />
    <div class="surface" class:writing={ctl.penWriting && !ctl.overHandle} class:panning={ctl.panHeld} class:grabbing={ctl.pan !== null} bind:this={surface}></div>
    {#each shown as { a, at } (a.key)}
      {@const out = a.result}
      <div class="answer" style:left="{at.x + 12}px" style:top="{at.y}px" style:font-size="{answerSize}px" title={a.line.latex ? `Read as: ${a.line.latex}` : ""}>
        {#if out.error}
          <span class="err">{out.error}</span>
        {:else if out.exact}
          <span class="exact">{@html tex(`${a.line.kind === "solve" ? "\\Rightarrow\\ " : "= "}${out.exact}`)}</span>
          {#if out.numeric}<span class="num">{@html tex(`\\approx ${out.numeric}`)}</span>{/if}
        {:else if out.done}
          <span class="ok" aria-label="Taken in"><Icon name="check" size={14} /></span>
        {/if}
      </div>
    {/each}
    {#if empty}
      <p class="empty">Write maths with any tool, e.g. <i>a = 2</i>, then <i>a + 1 =</i> below it, and press Solve.</p>
    {/if}
  </div>

  <footer>
    {#if session.error}<p class="problem" role="alert"><Icon name="alert" size={14} />{session.error}</p>{:else}<span></span>{/if}
    <button type="button" class="solve" disabled={busy || empty} onclick={() => void solve()}>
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
  .area {
    position: relative;
    overflow: hidden;
    min-height: 0;
  }
  .area > :global(*:first-child) {
    position: absolute;
    inset: 0;
  }
  .surface {
    position: absolute;
    inset: 0;
    touch-action: none;
  }
  .surface.writing {
    cursor: none;
  }
  .surface.panning {
    cursor: grab;
  }
  .surface.grabbing {
    cursor: grabbing;
  }
  .answer {
    position: absolute;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    gap: 10px;
    white-space: nowrap;
    color: var(--oxblood);
    pointer-events: auto;
  }
  .num {
    color: var(--ui-muted);
    font-size: 0.8em;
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
    top: 14px;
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
