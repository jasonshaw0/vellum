<script lang="ts">
  import { onMount } from "svelte";
  import { LINE_SPACING } from "../../engine/constants";
  import type { RawSample, Vec } from "../../engine/types";
  import { localDateKey } from "../../doc/date";
  import { PageDoc } from "../../doc/pageDoc";
  import { parsePage, serializePage } from "../../doc/serialize";
  import { attachPenCapture } from "../../input/capture";
  import { createPresetStore } from "../../pens/store";
  import type { PenPreset } from "../../pens/types";
  import { StrokeCache, prepareStroke, type PreparedStroke } from "../../render/prepared";
  import { actionFor, type Action } from "../../view/keys";
  import { screenToPage, wholePageView, zoomLayout, type Rect, type ViewTransform } from "../../view/mapper";
  import { advance, afterStroke, createBox, moveBox, newLine, resizeBox, setZoom, type ZoomBox } from "../../view/zoomBox";
  import PenLab from "../penLab/PenLab.svelte";
  import { load, save } from "../storage";
  import Hud from "./Hud.svelte";
  import PageView from "./PageView.svelte";

  type Mode = "zoom" | "whole";
  const TOOLBAR_H = 44;
  const KEYS = {
    pens: "pcnotes.pens",
    pen: "pcnotes.notebook.pen",
    mode: "pcnotes.view.mode",
    page: (d: string) => `pcnotes.page.${d}`,
    box: (d: string) => `pcnotes.view.box.${d}`,
  };

  // ---------- pens ----------
  const store = createPresetStore(load(KEYS.pens));
  let storeVersion = $state(0);
  let activePenId = $state(store.get(load(KEYS.pen) ?? "")?.id ?? store.list()[0]!.id);
  const presets = $derived.by(() => {
    void storeVersion;
    return store.list();
  });
  const activePen: PenPreset = $derived.by(() => {
    void storeVersion;
    return store.get(activePenId) ?? store.list()[0]!;
  });

  function storeChanged() {
    storeVersion++;
    save(KEYS.pens, store.serialize());
  }
  function selectPen(id: string) {
    activePenId = id;
    save(KEYS.pen, id);
  }

  // ---------- page ----------
  // The page is fixed when the app opens; it does not jump to a new day at midnight.
  const date = localDateKey(new Date());
  const doc = new PageDoc(parsePage(load(KEYS.page(date)) ?? "", date));
  let docVersion = $state(doc.version);
  let everHadStrokes = doc.strokes.length > 0;
  const cache = new StrokeCache();
  const prepared: PreparedStroke[] = $derived.by(() => {
    void docVersion;
    const list = doc.strokes.map((s) => cache.get(s));
    cache.prune(new Set(doc.strokes.map((s) => s.id)));
    return list;
  });

  function changed() {
    docVersion = doc.version;
    if (doc.strokes.length) everHadStrokes = true;
  }

  // Auto-save (stopgap until step 4 writes page files to the notes folder).
  let saveTimer = 0;
  $effect(() => {
    void docVersion;
    if (!everHadStrokes) return;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => save(KEYS.page(date), serializePage(doc.toPage())), 500);
  });

  // ---------- view ----------
  let vw = $state(window.innerWidth);
  let vh = $state(window.innerHeight);
  const aspect = $derived(vw / vh);
  let mode: Mode = $state(load(KEYS.mode) === "whole" ? "whole" : "zoom");
  let box: ZoomBox = $state(loadBox());
  let scrollY = $state(0);

  function loadBox(): ZoomBox {
    const a = window.innerWidth / window.innerHeight;
    try {
      const b = JSON.parse(load(KEYS.box(date)) ?? "null");
      if (b && [b.x, b.y, b.zoom].every((n) => typeof n === "number" && Number.isFinite(n))) {
        return resizeBox({ ...createBox(a, b.zoom), x: b.x, y: b.y }, a);
      }
    } catch {
      // fall through to a fresh box
    }
    return createBox(a);
  }

  $effect(() => save(KEYS.box(date), JSON.stringify({ x: box.x, y: box.y, zoom: box.zoom })));
  $effect(() => save(KEYS.mode, mode));

  const viewport: Rect = $derived({ x: 0, y: 0, w: vw, h: vh });
  const layout = $derived(zoomLayout(viewport, box));
  const pageArea: Rect = $derived({ x: 0, y: TOOLBAR_H, w: vw, h: Math.max(1, vh - TOOLBAR_H) });
  const wholeView: ViewTransform = $derived(wholePageView(pageArea, scrollY));
  /** Where pen input lands on the page. */
  const inputView: ViewTransform = $derived(mode === "zoom" ? layout.input : wholeView);

  // ---------- writing ----------
  let surface: HTMLDivElement | undefined = $state();
  let labOpen = $state(false);
  let live: PreparedStroke | null = $state(null);
  let hover: Vec | null = $state(null);
  let current: { raw: RawSample[]; pen: PenPreset; seed: number } | null = null;

  function toPage(cx: number, cy: number): Vec {
    return screenToPage(inputView, { x: cx, y: cy });
  }

  function commit() {
    const c = current;
    current = null;
    live = null;
    if (!c) return;
    doc.add({ id: crypto.randomUUID(), raw: c.raw, pen: c.pen, seed: c.seed });
    changed();
    if (mode === "zoom") box = afterStroke(box, c.raw[c.raw.length - 1]!);
  }

  $effect(() => {
    if (!surface || labOpen) return;
    const el = surface;
    const onHover = (e: PointerEvent) => {
      if (e.pointerType !== "touch") hover = toPage(e.clientX, e.clientY);
    };
    const onLeave = () => (hover = null);
    el.addEventListener("pointermove", onHover);
    el.addEventListener("pointerleave", onLeave);
    const detach = attachPenCapture(el, toPage, {
      onStart(s) {
        current = { raw: [s], pen: structuredClone($state.snapshot(activePen)) as PenPreset, seed: doc.strokes.length + 1 };
        live = prepareStroke(current, false);
      },
      onMove(samples, predicted) {
        if (!current) return;
        current.raw.push(...samples);
        live = prepareStroke({ ...current, raw: predicted.length ? current.raw.concat(predicted) : current.raw }, false);
      },
      onEnd: commit,
      onCancel: commit,
    });
    return () => {
      el.removeEventListener("pointermove", onHover);
      el.removeEventListener("pointerleave", onLeave);
      detach();
    };
  });

  // ---------- keyboard ----------
  function run(a: Action): boolean {
    if (labOpen) {
      if (a.kind === "escape" || a.kind === "penLab") {
        labOpen = false;
        return true;
      }
      return false;
    }
    switch (a.kind) {
      case "undo":
        if (doc.undo()) changed();
        return true;
      case "redo":
        if (doc.redo()) changed();
        return true;
      case "toggleMode":
        mode = mode === "zoom" ? "whole" : "zoom";
        if (mode === "whole") scrollY = Math.max(0, box.y - LINE_SPACING * 3);
        return true;
      case "penLab":
        labOpen = true;
        return true;
      case "pen": {
        const p = presets[a.index];
        if (p) selectPen(p.id);
        return true;
      }
      case "advance":
        if (mode === "zoom") box = advance(box);
        else scrollY += (0.5 * pageArea.h) / wholeView.scale;
        return true;
      case "newLine":
        if (mode === "zoom") box = newLine(box);
        return mode === "zoom";
      case "zoom":
        if (mode === "zoom") box = setZoom(box, box.zoom + a.delta, aspect);
        return mode === "zoom";
      case "move":
        if (mode === "zoom") box = moveBox(box, a.dx * box.w, a.dy * LINE_SPACING);
        else scrollY = Math.max(0, scrollY + a.dy * LINE_SPACING * 2);
        return true;
      default:
        return false;
    }
  }

  function onKey(e: KeyboardEvent) {
    const a = actionFor({
      key: e.key,
      ctrlKey: e.ctrlKey,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      targetTag: (e.target as Element | null)?.tagName,
    });
    if (a && run(a)) e.preventDefault();
  }

  function onWheel(e: WheelEvent) {
    if (labOpen) return;
    if (mode === "whole") scrollY = Math.max(0, scrollY + e.deltaY / wholeView.scale);
    else box = moveBox(box, 0, Math.sign(e.deltaY) * LINE_SPACING);
  }

  onMount(() => {
    const onResize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      box = resizeBox(box, vw / vh);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      clearTimeout(saveTimer);
      if (everHadStrokes) save(KEYS.page(date), serializePage(doc.toPage()));
    };
  });

  // ---------- overlays ----------
  function crosshair(ctx: CanvasRenderingContext2D, v: ViewTransform, p: Vec) {
    const r = 9 / v.scale;
    ctx.strokeStyle = "#d6453d";
    ctx.lineWidth = 1.5 / v.scale;
    ctx.beginPath();
    ctx.moveTo(p.x - r, p.y);
    ctx.lineTo(p.x + r, p.y);
    ctx.moveTo(p.x, p.y - r);
    ctx.lineTo(p.x, p.y + r);
    ctx.stroke();
  }

  const overviewOverlay = $derived.by(() => {
    const b = box, h = hover;
    return (ctx: CanvasRenderingContext2D, v: ViewTransform) => {
      ctx.strokeStyle = "#d6453d";
      ctx.lineWidth = 2 / v.scale;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      if (h) {
        ctx.fillStyle = "#d6453d";
        ctx.beginPath();
        ctx.arc(h.x, h.y, 3 / v.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    };
  });

  const boxOverlay = $derived.by(() => {
    const b = box, h = hover;
    return (ctx: CanvasRenderingContext2D, v: ViewTransform) => {
      ctx.fillStyle = "rgba(214, 69, 61, 0.06)";
      ctx.fillRect(b.x + 0.75 * b.w, b.y, 0.25 * b.w, b.h);
      if (h) crosshair(ctx, v, h);
    };
  });

  const wholeOverlay = $derived.by(() => {
    const h = hover;
    return (ctx: CanvasRenderingContext2D, v: ViewTransform) => {
      if (h) crosshair(ctx, v, h);
    };
  });
</script>

<div class="notebook" onwheel={onWheel}>
  {#if mode === "zoom"}
    <PageView {prepared} version={docVersion} view={layout.overview} {live} overlay={overviewOverlay} />
    <PageView {prepared} version={docVersion} view={layout.box} {live} overlay={boxOverlay} frame />
    <Hud {date} pen={activePen} tool="pen" zoom={box.zoom} selected={0} />
    <div class="surface zoom" bind:this={surface}></div>
  {:else}
    <header class="toolbar" style:height="{TOOLBAR_H}px">
      <span class="date">{date}</span>
      <span class="spacer"></span>
      <button onclick={() => run({ kind: "toggleMode" })} title="M">Zoom box</button>
      <button onclick={() => run({ kind: "penLab" })} title="P">Pen Lab</button>
    </header>
    <PageView {prepared} version={docVersion} view={wholeView} {live} overlay={wholeOverlay} />
    <div class="surface whole" style:top="{TOOLBAR_H}px" bind:this={surface}></div>
  {/if}

  {#if labOpen}
    <div class="lab">
      <PenLab {store} onstorechange={storeChanged} onclose={() => (labOpen = false)} initialId={activePenId} />
    </div>
  {/if}
</div>

<style>
  .notebook {
    position: fixed;
    inset: 0;
    background: #3a3d44;
    overflow: hidden;
  }
  .surface {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2;
  }
  .surface.zoom {
    top: 0;
    cursor: none;
  }
  .surface.whole {
    cursor: crosshair;
  }
  .toolbar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0 0.75rem;
    background: var(--panel);
    border-bottom: 1px solid var(--line);
    z-index: 3;
    box-sizing: border-box;
  }
  .date {
    font-weight: 600;
  }
  .spacer {
    flex: 1;
  }
  .lab {
    position: fixed;
    inset: 0;
    z-index: 10;
  }
</style>
