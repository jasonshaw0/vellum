<script lang="ts">
  import { onMount } from "svelte";
  import { LINE_SPACING } from "../../engine/constants";
  import type { RawSample, Vec } from "../../engine/types";
  import { localDateKey } from "../../doc/date";
  import { eraserHits, lassoSelect, selectionBounds } from "../../doc/hit";
  import { PageDoc } from "../../doc/pageDoc";
  import { parsePage, serializePage } from "../../doc/serialize";
  import { attachPenCapture } from "../../input/capture";
  import { createPresetStore } from "../../pens/store";
  import type { PenPreset } from "../../pens/types";
  import { StrokeCache, paintPrepared, prepareStroke, type PreparedStroke } from "../../render/prepared";
  import { DEFAULT_BINDINGS, heldFromPointer, matches } from "../../keys/binding";
  import type { ActionId } from "../../keys/actions";
  import { mustPrevent, resolveKey } from "../../view/keys";
  import { gestureRouter } from "../../view/gesture";
  import { pageToScreen, screenToPage, wholePageView, zoomLayout, type Rect, type ViewTransform } from "../../view/mapper";
  import { advance, afterStroke, createBox, moveBox, newLine, resizeBox, setZoom, type ZoomBox } from "../../view/zoomBox";
  import PenLab from "../penLab/PenLab.svelte";
  import { createAutosaver } from "../autosave";
  import { load, save } from "../storage";
  import { createSettingsStore } from "../settings/store.svelte";
  import Hud from "./Hud.svelte";
  import PageView from "./PageView.svelte";
  import PenBar from "./PenBar.svelte";
  import type { Tool } from "./tool";

  type Mode = "zoom" | "whole";
  /** What a pen gesture does: the active tool, or panning the view while Alt is held. */
  type Gesture = Tool | "pan";
  const TOOLBAR_H = 44;
  const KEYS = {
    pens: "pcnotes.pens",
    pen: "pcnotes.notebook.pen",
    mode: "pcnotes.view.mode",
    page: (d: string) => `pcnotes.page.${d}`,
    box: (d: string) => `pcnotes.view.box.${d}`,
  };

  // ---------- pens ----------
  const settings = createSettingsStore();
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

  // Auto-save (stopgap until step 4 writes page files to the notes folder). A failed
  // write (storage full) is shown and retried; closing the window flushes immediately.
  let saveFailed = $state(false);
  const autosaver = createAutosaver(
    () => save(KEYS.page(date), serializePage(doc.toPage())),
    500,
    (ok) => (saveFailed = !ok),
  );
  $effect(() => {
    void docVersion;
    if (everHadStrokes) autosaver.schedule();
  });

  // ---------- view ----------
  let vw = $state(window.innerWidth);
  let vh = $state(window.innerHeight);
  const aspect = $derived(vw / vh);
  let mode: Mode = $state(load(KEYS.mode) === "whole" ? "whole" : "zoom");
  let box: ZoomBox = $state.raw(loadBox());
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

  $effect(() => {
    save(KEYS.box(date), JSON.stringify({ x: box.x, y: box.y, zoom: box.zoom }));
  });
  $effect(() => {
    save(KEYS.mode, mode);
  });

  const viewport: Rect = $derived({ x: 0, y: 0, w: vw, h: vh });
  const layout = $derived(zoomLayout(viewport, box));
  const pageArea: Rect = $derived({ x: 0, y: TOOLBAR_H, w: vw, h: Math.max(1, vh - TOOLBAR_H) });
  const wholeView: ViewTransform = $derived(wholePageView(pageArea, scrollY));
  /** Where pen input lands on the page. */
  const inputView: ViewTransform = $derived(mode === "zoom" ? layout.input : wholeView);

  // ---------- writing ----------
  let surface: HTMLDivElement | undefined = $state();
  let labOpen = $state(false);
  let live: PreparedStroke | null = $state.raw(null);
  /** Where the pen hovers, in screen pixels. Kept on screen so the marker stays under
   *  the pen when the view moves (WASD, panning, advancing) without the pen moving. */
  let hoverScreen = $state.raw<Vec | null>(null);
  const hover: Vec | null = $derived(hoverScreen ? toPage(hoverScreen.x, hoverScreen.y) : null);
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

  // ---------- tools ----------
  let tool: Tool = $state("pen");
  /** Selected stroke ids (lasso). Ids survive moves, so this stays valid. */
  let selection: string[] = $state.raw([]);
  let lassoPath: Vec[] = $state.raw([]);
  let eraserPath: Vec[] = [];
  let erasing: Set<string> = $state.raw(new Set());
  let drag: { start: Vec; dx: number; dy: number } | null = $state.raw(null);
  const eraserRadius = $derived(Math.max(4, 0.5 * activePen.size));
  /** Alt held: the pen drags the page instead of using the tool. */
  let panHeld = $state(false);
  /** Where a pan started, in screen pixels, with the view it started from. */
  let pan: { screen: Vec; scale: number; box: ZoomBox; scrollY: number } | null = $state.raw(null);

  // Drop ids that no longer exist (after undo, erase...).
  const liveSelection = $derived.by(() => {
    void docVersion;
    const present = new Set(doc.strokes.map((s) => s.id));
    return selection.filter((id) => present.has(id));
  });
  const selectionRest = $derived(selectionBounds(prepared, liveSelection));
  const selectionBox = $derived.by(() => {
    const b = selectionRest;
    if (!b || !drag) return b;
    return { minX: b.minX + drag.dx, minY: b.minY + drag.dy, maxX: b.maxX + drag.dx, maxY: b.maxY + drag.dy };
  });
  // Depends on whether a drag is happening, not on its offset, so moving does not repaint the page.
  const dragging = $derived(drag !== null);
  const fade: Set<string> = $derived(dragging ? new Set(liveSelection) : erasing);
  const movingStrokes = $derived(dragging ? prepared.filter((p) => liveSelection.includes(p.id)) : []);

  function setTool(t: Tool) {
    // Finish a gesture in progress with the tool it started with before switching.
    router.abort();
    tool = t;
    lassoPath = [];
    erasing = new Set();
    drag = null;
    if (t !== "lasso") selection = [];
  }

  function insideSelection(p: Vec): boolean {
    const b = selectionRest;
    if (!b) return false;
    const pad = 6 / inputView.scale;
    return p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
  }

  function start(t: Gesture, s: RawSample) {
    if (t === "pan") {
      pan = { screen: pageToScreen(inputView, s), scale: inputView.scale, box, scrollY };
    } else if (t === "pen") {
      current = { raw: [s], pen: structuredClone($state.snapshot(activePen)) as PenPreset, seed: doc.strokes.length + 1 };
      live = prepareStroke(current, false);
    } else if (t === "eraser") {
      eraserPath = [s];
      erasing = new Set(eraserHits(prepared, eraserPath, eraserRadius));
    } else if (liveSelection.length && insideSelection(s)) {
      drag = { start: s, dx: 0, dy: 0 };
    } else {
      selection = [];
      lassoPath = [s];
    }
  }

  function moveTo(t: Gesture, samples: RawSample[], predicted: RawSample[]) {
    const last = samples[samples.length - 1];
    if (!last) return;
    if (t === "pan") {
      if (!pan) return;
      // Samples are mapped through the view as it is now, so go back to screen pixels;
      // the page follows the pen.
      const p = pageToScreen(inputView, last);
      const dx = (p.x - pan.screen.x) / pan.scale;
      const dy = (p.y - pan.screen.y) / pan.scale;
      if (mode === "zoom") box = moveBox(pan.box, -dx, -dy);
      else scrollY = Math.max(0, pan.scrollY - dy);
    } else if (t === "pen") {
      if (!current) return;
      current.raw.push(...samples);
      live = prepareStroke({ ...current, raw: predicted.length ? current.raw.concat(predicted) : current.raw }, false);
    } else if (t === "eraser") {
      if (!eraserPath.length) return;
      // Only the new part of the path needs testing.
      const segment = [eraserPath[eraserPath.length - 1]!, ...samples];
      eraserPath.push(...samples);
      const hits = eraserHits(prepared, segment, eraserRadius).filter((id) => !erasing.has(id));
      if (hits.length) erasing = new Set([...erasing, ...hits]);
    } else if (drag) {
      drag = { ...drag, dx: last.x - drag.start.x, dy: last.y - drag.start.y };
    } else if (lassoPath.length) {
      lassoPath = [...lassoPath, ...samples];
    }
  }

  function end(t: Gesture) {
    if (t === "pan") {
      pan = null;
      return;
    }
    if (t === "pen") return commit();
    if (t === "eraser") {
      if (erasing.size) {
        doc.remove([...erasing]);
        changed();
      }
      eraserPath = [];
      erasing = new Set();
    } else if (drag) {
      doc.move(liveSelection, drag.dx, drag.dy);
      drag = null;
      changed();
    } else if (lassoPath.length) {
      selection = lassoSelect(prepared, lassoPath);
      lassoPath = [];
    }
  }

  const router = gestureRouter<Gesture>(() => (panHeld ? "pan" : tool), { start, move: moveTo, end });

  $effect(() => {
    if (!surface || labOpen) return;
    const el = surface;
    // Pointer events carry the Alt state too, so a missed keyup cannot leave panning stuck.
    const syncPan = (e: PointerEvent) => {
      for (const b of DEFAULT_BINDINGS.pan) {
        const held = heldFromPointer(b, e);
        if (held !== null) {
          panHeld = held;
          return;
        }
      }
    };
    const onHover = (e: PointerEvent) => {
      syncPan(e);
      if (e.pointerType !== "touch") hoverScreen = { x: e.clientX, y: e.clientY };
    };
    const onLeave = () => (hoverScreen = null);
    // Registered before the capture so Alt is known when the gesture starts.
    el.addEventListener("pointerdown", syncPan);
    el.addEventListener("pointermove", onHover);
    el.addEventListener("pointerleave", onLeave);
    const detach = attachPenCapture(el, toPage, router);
    return () => {
      // Mode switch or Pen Lab mid-stroke: finish the stroke instead of dropping it.
      router.abort();
      el.removeEventListener("pointerdown", syncPan);
      el.removeEventListener("pointermove", onHover);
      el.removeEventListener("pointerleave", onLeave);
      detach();
    };
  });

  // ---------- keyboard ----------
  function run(a: ActionId | "escape"): boolean {
    if (labOpen) {
      if (a === "escape" || a === "penLab") {
        labOpen = false;
        return true;
      }
      return false;
    }
    switch (a) {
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
      case "slot1":
      case "slot2":
      case "slot3":
      case "slot4":
      case "slot5":
      case "slot6":
      case "slot7":
      case "slot8":
      case "slot9": {
        const p = presets[Number(a.slice(4)) - 1];
        if (p) {
          selectPen(p.id);
          setTool("pen");
        }
        return true;
      }
      case "eraser":
        setTool(tool === "eraser" ? "pen" : "eraser");
        return true;
      case "lasso":
        setTool(tool === "lasso" ? "pen" : "lasso");
        return true;
      case "deleteSelection":
        if (!liveSelection.length) return false;
        doc.remove(liveSelection);
        selection = [];
        changed();
        return true;
      case "escape":
        if (liveSelection.length) selection = [];
        else setTool("pen");
        return true;
      case "advance":
        if (mode === "zoom") box = advance(box);
        else scrollY += (0.5 * pageArea.h) / wholeView.scale;
        return true;
      case "newLine":
        if (mode === "zoom") box = newLine(box);
        return mode === "zoom";
      case "zoomIn":
      case "zoomOut":
        if (mode === "zoom") box = setZoom(box, box.zoom + (a === "zoomIn" ? 0.25 : -0.25), aspect);
        return mode === "zoom";
      case "moveLeft":
      case "moveRight":
      case "moveUp":
      case "moveDown": {
        const dx = a === "moveLeft" ? -0.3 : a === "moveRight" ? 0.3 : 0;
        const dy = a === "moveUp" ? -1 : a === "moveDown" ? 1 : 0;
        if (mode === "zoom") box = moveBox(box, dx * box.w, dy * LINE_SPACING);
        else scrollY = Math.max(0, scrollY + dy * LINE_SPACING * 2);
        return true;
      }
      default:
        return false;
    }
  }

  function keyInput(e: KeyboardEvent) {
    return {
      key: e.key,
      ctrlKey: e.ctrlKey,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      targetTag: (e.target as Element | null)?.tagName,
      targetType: (e.target as HTMLInputElement | null)?.type,
    };
  }

  function onKey(e: KeyboardEvent) {
    const a = resolveKey(DEFAULT_BINDINGS, keyInput(e));
    if (a === "pan") {
      // Held for panning; keep the browser from treating it as a menu key.
      panHeld = true;
      e.preventDefault();
      return;
    }
    if (a && (run(a) || mustPrevent(a))) e.preventDefault();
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
    const flush = () => autosaver.flush();
    const onHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("resize", onResize);
    const onKeyUp = (e: KeyboardEvent) => {
      if (!DEFAULT_BINDINGS.pan.some((b) => matches(b, keyInput(e)))) return;
      panHeld = false;
      e.preventDefault();
    };
    const onBlur = () => (panHeld = false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onHidden);
      flush();
      autosaver.dispose();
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

  /** Lasso path, eraser ring and the selection being dragged; drawn in every view. */
  const toolOverlay = $derived.by(() => {
    const path = lassoPath, t = tool, h = hover, r = eraserRadius, d = drag, moving = movingStrokes;
    return (ctx: CanvasRenderingContext2D, v: ViewTransform) => {
      if (path.length > 1) {
        ctx.strokeStyle = "#3b5bab";
        ctx.lineWidth = 1.5 / v.scale;
        ctx.setLineDash([5 / v.scale, 4 / v.scale]);
        ctx.beginPath();
        ctx.moveTo(path[0]!.x, path[0]!.y);
        for (const p of path) ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (t === "eraser" && h) {
        ctx.strokeStyle = "#6b7280";
        ctx.lineWidth = 1.5 / v.scale;
        ctx.beginPath();
        ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (d) {
        ctx.save();
        ctx.translate(d.dx, d.dy);
        for (const p of moving) paintPrepared(ctx, p);
        ctx.restore();
      }
    };
  });

  const overviewOverlay = $derived.by(() => {
    const b = box, h = hover, extra = toolOverlay;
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
      extra(ctx, v);
    };
  });

  const boxOverlay = $derived.by(() => {
    const b = box, h = hover, t = tool, extra = toolOverlay;
    return (ctx: CanvasRenderingContext2D, v: ViewTransform) => {
      ctx.fillStyle = "rgba(214, 69, 61, 0.06)";
      ctx.fillRect(b.x + 0.75 * b.w, b.y, 0.25 * b.w, b.h);
      if (h && t !== "eraser") crosshair(ctx, v, h);
      extra(ctx, v);
    };
  });

  const wholeOverlay = $derived.by(() => {
    const h = hover, t = tool, extra = toolOverlay;
    return (ctx: CanvasRenderingContext2D, v: ViewTransform) => {
      if (h && t !== "eraser") crosshair(ctx, v, h);
      extra(ctx, v);
    };
  });
</script>

<div class="notebook" onwheel={onWheel}>
  {#if mode === "zoom"}
    <PageView paper={settings.current.paper} {prepared} version={docVersion} view={layout.overview} {live} {fade} selection={selectionBox} overlay={overviewOverlay} />
    <PageView paper={settings.current.paper} {prepared} version={docVersion} view={layout.box} {live} {fade} selection={selectionBox} overlay={boxOverlay} frame />
    <Hud {date} pen={activePen} tool={panHeld || pan ? "pan" : tool} zoom={box.zoom} selected={liveSelection.length} unsaved={saveFailed} />
    <div class="surface zoom" bind:this={surface}></div>
  {:else}
    <header class="toolbar" style:height="{TOOLBAR_H}px">
      <span class="date">{date}</span>
      {#if saveFailed}<span class="unsaved">Not saved: storage is full</span>{/if}
      <span class="spacer"></span>
      <PenBar
        {presets}
        activeId={activePenId}
        {tool}
        canUndo={docVersion >= 0 && doc.canUndo()}
        canRedo={docVersion >= 0 && doc.canRedo()}
        onpen={(id) => {
          selectPen(id);
          setTool("pen");
        }}
        ontool={setTool}
        onundo={() => run("undo")}
        onredo={() => run("redo")}
        onmode={() => run("toggleMode")}
        onlab={() => run("penLab")}
      />
    </header>
    <PageView paper={settings.current.paper} {prepared} version={docVersion} view={wholeView} {live} {fade} selection={selectionBox} overlay={wholeOverlay} />
    <div class="surface whole" class:panning={panHeld} class:grabbing={pan !== null} style:top="{TOOLBAR_H}px" bind:this={surface}></div>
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
  .surface.whole.panning {
    cursor: grab;
  }
  .surface.whole.grabbing {
    cursor: grabbing;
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
  .unsaved {
    color: #b3261e;
    font-weight: 600;
  }
  .lab {
    position: fixed;
    inset: 0;
    z-index: 10;
  }
</style>
