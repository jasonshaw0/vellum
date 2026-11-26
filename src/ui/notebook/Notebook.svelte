<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type { RawSample, Vec } from "../../engine/types";
  import { eraserHits, lassoSelect, selectionBounds } from "../../doc/hit";
  import { attachPenCapture } from "../../input/capture";
  import { lookOf } from "../../pens/look";
  import type { PresetStore } from "../../pens/store";
  import type { PageSession } from "../../notes/pageSession";
  import type { PenPreset } from "../../pens/types";
  import { StrokeCache, paintPrepared, prepareStroke, type PreparedStroke } from "../../render/prepared";
  import { heldFromPointer, matches } from "../../keys/binding";
  import type { ActionId } from "../../keys/actions";
  import { mustPrevent, resolveKey } from "../../view/keys";
  import { gestureRouter, gestureView } from "../../view/gesture";
  import { pageToScreen, screenToPage, type Rect, type ViewTransform } from "../../view/mapper";
  import { quickEdit as applyQuickEdit, type QuickChange } from "../../tools/quickEdit";
  import { ERASER, LASSO, marginList, pushRecentColor, slotId, syncPinned, type ToolId } from "../../tools/tray";
  import type { ToolSettings } from "../../settings/types";
  import { followScroll, inRect, isTap, pageView, screenLayout, stripView } from "../../view/strip";
  import { camView, clampCam, panBy, wheelZoomFactor, zoomAt, type PageCam } from "../../view/pageZoom";
  import { advance, afterStroke, boxAtTap, createBox, moveBox, newLine, onLine, resizeBox, setLines, type BoxEnv, type ZoomBox } from "../../view/zoomBox";
  import PenLab from "../penLab/PenLab.svelte";
  import Settings from "../settings/Settings.svelte";
  import { load, save } from "../storage";
  import type { SettingsStore } from "../settings/store.svelte";
  import PageView from "./PageView.svelte";
  import QuickEdit from "./QuickEdit.svelte";
  import StatusCorner from "./StatusCorner.svelte";
  import ToolMargin, { type MarginTool } from "./ToolMargin.svelte";
  import type { Tool } from "./tool";

  type Mode = "zoom" | "whole";
  /** What a pen gesture does: the active tool, or panning the view while Alt is held. */
  type Gesture = Tool | "pan";
  const KEYS = {
    pen: "pcnotes.notebook.pen",
    mode: "pcnotes.view.mode",
    pageZoom: "pcnotes.view.pageZoom",
    box: (id: string) => `pcnotes.view.box.${id}`,
  };

  interface Props {
    settings: SettingsStore;
    /** The pens (saved by the app when `onpenschange` is called). */
    store: PresetStore;
    /** The open page. The notebook is re-created for each page. */
    page: PageSession;
    /** "Course · Page" for the status corner. */
    title: string;
    /** Why saving fails, while it does. */
    saveError: string | null;
    /** Something covers the notebook (Library, a dialog): the pen is a pointer, keys wait. */
    blocked: boolean;
    notesFolder: string;
    onpenschange(): void;
    onlibrary(): void;
    onchangefolder(): void;
  }
  let { settings, store, page, title, saveError, blocked, notesFolder, onpenschange, onlibrary, onchangefolder }: Props = $props();
  const keys = $derived(settings.current.keys);

  // ---------- pens ----------
  let storeVersion = $state(0);
  // The pen store lives as long as the app; the notebook is re-created per page.
  let activePenId = $state(untrack(() => store.get(load(KEYS.pen) ?? "")?.id ?? store.list()[0]!.id));
  const activePen: PenPreset = $derived.by(() => {
    void storeVersion;
    return store.get(activePenId) ?? store.list()[0]!;
  });

  function storeChanged() {
    storeVersion++;
    onpenschange();
    syncTools();
  }
  function selectPen(id: string) {
    activePenId = id;
    save(KEYS.pen, id);
  }
  /** Pins new pens, drops deleted ones, and keeps the active pen one that exists. */
  function syncTools() {
    const ids = [...store.list().map((p) => p.id), ERASER, LASSO];
    settings.update((s) => {
      s.tools = syncPinned(s.tools, ids);
    });
    if (!store.get(activePenId)) {
      const first = settings.current.tools.pinned.find((id) => store.get(id));
      selectPen(first ?? store.list()[0]!.id);
    }
  }
  syncTools();

  // ---------- page ----------
  // Fixed for the notebook's life: opening another page re-creates the notebook.
  const doc = untrack(() => page.doc);
  const pageId = doc.id;
  const readonly = untrack(() => page.readonly);
  let docVersion = $state(doc.version);
  const cache = new StrokeCache();
  const prepared: PreparedStroke[] = $derived.by(() => {
    void docVersion;
    const list = doc.strokes.map((s) => cache.get(s));
    cache.prune(new Set(doc.strokes.map((s) => s.id)));
    return list;
  });

  /** Every change is saved by the page session (debounced, retried, flushed on close). */
  function changed() {
    docVersion = doc.version;
    untrack(() => page).changed();
  }

  // ---------- view ----------
  let vw = $state(window.innerWidth);
  let vh = $state(window.innerHeight);
  const writing = $derived(settings.current.writing);
  const spacing = $derived(settings.current.paper.spacing);
  let mode: Mode = $state(load(KEYS.mode) === "whole" ? "whole" : "zoom");
  let scrollY = $state(0);
  /** Whole-page mode: free zoom (1 = page fits the column) and sideways scroll, in page units. */
  let pageZoom = $state(Number(load(KEYS.pageZoom)) || 1);
  let scrollX = $state(0);

  /** The strip layout; it also sizes the box in whole mode, so the box keeps its shape. */
  const stripLayout = $derived(screenLayout({ x: 0, y: 0, w: vw, h: vh }, "zoom", writing.stripHeight));
  const layout = $derived(mode === "zoom" ? stripLayout : screenLayout({ x: 0, y: 0, w: vw, h: vh }, "whole", writing.stripHeight));
  const env: BoxEnv = $derived({ aspect: stripLayout.strip!.w / stripLayout.strip!.h, spacing });
  let box: ZoomBox = $state.raw(loadBox());

  function loadBox(): ZoomBox {
    const e = env;
    const num = (n: unknown) => typeof n === "number" && Number.isFinite(n);
    try {
      const b = JSON.parse(load(KEYS.box(pageId)) ?? "null");
      if (b && num(b.x) && num(b.y)) {
        if (num(b.lines)) return moveBox({ ...createBox(e, b.lines), x: b.x, y: b.y }, 0, 0, e);
        // Saved before the strip as { x, y, zoom }, with y the top of the old box.
        if (num(b.zoom)) return onLine(createBox(e, writing.stripLines), Math.max(1, Math.round(b.y / e.spacing) + 1), b.x, e);
      }
    } catch {
      // fall through to a fresh box
    }
    return createBox(e, writing.stripLines);
  }

  $effect(() => {
    save(KEYS.box(pageId), JSON.stringify({ x: box.x, y: box.y, lines: box.lines }));
  });
  $effect(() => {
    save(KEYS.mode, mode);
  });
  $effect(() => {
    save(KEYS.pageZoom, String(pageZoom));
  });

  // Re-size the box when the window, strip height or line spacing change, keeping its line and x.
  let sizedFor: BoxEnv | null = null;
  $effect(() => {
    const e = env;
    const prev = sizedFor;
    sizedFor = e;
    if (!prev || (prev.aspect === e.aspect && prev.spacing === e.spacing)) return;
    box = resizeBox(untrack(() => box), e, prev.spacing);
  });

  const cam: PageCam = $derived({ zoom: pageZoom, x: scrollX, y: scrollY });
  function setCam(c: PageCam) {
    pageZoom = c.zoom;
    scrollX = c.x;
    scrollY = c.y;
  }
  /** The page in the page area: at normal size in zoom mode, freely zoomed in whole mode. */
  const pageT: ViewTransform = $derived(mode === "whole" ? camView(layout.pageArea, cam) : pageView(layout.pageArea, scrollY));

  // Whole mode: keep the zoomed page in range when the window or mode changes.
  $effect(() => {
    if (mode !== "whole") return;
    const area = layout.pageArea;
    const c = untrack(() => cam);
    const k = clampCam(area, c);
    if (k.zoom !== c.zoom || k.x !== c.x || k.y !== c.y) setCam(k);
  });
  /** The magnified strip (zoom mode). */
  const stripT: ViewTransform = $derived(stripView(stripLayout.strip!, box));
  /** Where pen input lands on the page. */
  const inputView: ViewTransform = $derived(mode === "zoom" ? stripT : pageT);
  /** The input view, frozen from pen-down to pen-up: moving the box mid-stroke only changes what is shown. */
  const input = gestureView(() => inputView);
  /** Where a stroke may start: the strip, or the page column in whole mode. */
  const writingArea: Rect = $derived(layout.strip ?? layout.pageArea);

  // The page scrolls only when the red frame would leave the page area.
  $effect(() => {
    if (mode !== "zoom") return;
    const b = box, area = layout.pageArea;
    scrollY = untrack(() => followScroll(scrollY, b, pageView(area, scrollY)));
  });

  // ---------- writing ----------
  let surface: HTMLDivElement | undefined = $state();
  let labOpen = $state(false);
  /** The pen to show first when the Pen Lab opens. */
  let labPenId = $state("");
  let settingsOpen = $state(false);
  /** Pen Lab, Settings, the Library or a dialog covers the notebook: the pen is a pointer, never ink. */
  const overlayOpen = $derived(labOpen || settingsOpen || blocked);
  let live: PreparedStroke | null = $state.raw(null);
  /** Where the pen hovers, in screen pixels. Kept on screen so the marker stays under
   *  the pen when the view moves (WASD, panning, advancing) without the pen moving. */
  let hoverScreen = $state.raw<Vec | null>(null);
  /** A gesture is in progress; it maps through the input view wherever the pen goes. */
  let inGesture = $state(false);
  /** The pen is over where it writes, or mid-gesture: the crosshair and eraser ring show. */
  const penWriting = $derived(inGesture || (hoverScreen !== null && inRect(writingArea, hoverScreen)));
  const hover: Vec | null = $derived(hoverScreen ? screenToPage(penWriting ? inputView : pageT, hoverScreen) : null);
  let current: { raw: RawSample[]; pen: PenPreset; seed: number } | null = null;

  function toPage(cx: number, cy: number): Vec {
    return screenToPage(input.view(), { x: cx, y: cy });
  }

  function commit() {
    const c = current;
    current = null;
    live = null;
    if (!c) return;
    doc.add({ id: crypto.randomUUID(), raw: c.raw, pen: c.pen, seed: c.seed });
    changed();
    if (mode === "zoom") {
      const w = writing;
      box = afterStroke(box, c.raw[c.raw.length - 1]!, { zone: w.advanceZone, step: w.advanceStep, onLift: w.advanceOnLift }, env);
    }
  }

  // ---------- tools ----------
  let tool: Tool = $state("pen");
  /** Selected stroke ids (lasso). Ids survive moves, so this stays valid. */
  let selection: string[] = $state.raw([]);
  let lassoPath: Vec[] = $state.raw([]);
  let eraserPath: Vec[] = [];
  let erasing: Set<string> = $state.raw(new Set());
  let drag: { start: Vec; dx: number; dy: number } | null = $state.raw(null);
  const eraserRadius = $derived(settings.current.tools.eraserRadius);
  /** Alt held: the pen drags the page instead of using the tool. */
  let panHeld = $state(false);
  /** Where a pan started, in screen pixels, with the view it started from. */
  let pan: { screen: Vec; scale: number; box: ZoomBox; cam: PageCam } | null = $state.raw(null);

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
    closeQuickEdit();
    tool = t;
    lassoPath = [];
    erasing = new Set();
    drag = null;
    if (t !== "lasso") selection = [];
  }

  // ---------- tool margin ----------
  /** The margin's column is out (hover, Show tools); quick edit also keeps it out. */
  let toolsOpen = $state(false);
  /** The colour/size popover for the selected tool, beside it in the margin. */
  let quick: { kind: "pen" | "eraser"; at: Vec; startColor: string } | null = $state.raw(null);
  const currentId: ToolId = $derived.by(() => (tool === "eraser" ? ERASER : tool === "lasso" ? LASSO : activePenId));
  const marginTools: MarginTool[] = $derived.by(() => {
    void storeVersion;
    return marginList(settings.current.tools.pinned, currentId).flatMap((id): MarginTool[] => {
      if (id === ERASER) return [{ id, look: "eraser", name: "Eraser", size: eraserRadius }];
      if (id === LASSO) return [{ id, look: "lasso", name: "Lasso" }];
      const p = store.get(id);
      return p ? [{ id, look: lookOf(p), color: p.color, size: p.size, name: p.name }] : [];
    });
  });

  function pickTool(id: ToolId) {
    closeQuickEdit();
    toolsOpen = false;
    // With strokes selected, picking a pen only chooses what "Apply pen" uses; the selection stays.
    if (tool === "lasso" && liveSelection.length && store.get(id)) {
      selectPen(id);
      return;
    }
    if (id === ERASER) setTool("eraser");
    else if (id === LASSO) setTool("lasso");
    else if (store.get(id)) {
      selectPen(id);
      setTool("pen");
    }
  }

  function reselectTool(id: ToolId, at: Vec) {
    if (quick) return closeQuickEdit();
    if (id === LASSO) return;
    quick = { kind: id === ERASER ? "eraser" : "pen", at, startColor: activePen.color.toLowerCase() };
  }

  /** Closing quick edit files the pen's final colour under recent colours. */
  function closeQuickEdit() {
    const q = quick;
    if (!q) return;
    quick = null;
    const c = activePen.color.toLowerCase();
    if (q.kind !== "pen" || c === q.startColor) return;
    settings.update((s) => {
      s.tools.recentColors = pushRecentColor(s.tools.recentColors, c);
    });
  }

  /** Quick colour/size edit of any tool; shared by the margin's popover and Settings. */
  function quickEdit(id: ToolId, c: QuickChange): ToolId {
    const before = $state.snapshot(settings.current.tools) as ToolSettings;
    const r = applyQuickEdit(store, before, activePenId, id, c);
    if (r.tools !== before) {
      settings.update((s) => {
        s.tools = r.tools;
      });
    }
    if (r.activeId !== activePenId) selectPen(r.activeId);
    if (id !== ERASER && store.get(r.id)) storeChanged();
    return r.id;
  }

  function quickChange(c: { color?: string; size: number }) {
    if (quick) quickEdit(quick.kind === "eraser" ? ERASER : activePenId, c);
  }

  /** Pen Lab and Settings are never open together; opening one closes the other. */
  function openLab(id?: string) {
    closeQuickEdit();
    toolsOpen = false;
    settingsOpen = false;
    labPenId = id && store.get(id) ? id : activePenId;
    labOpen = true;
  }

  function openSettings() {
    closeQuickEdit();
    toolsOpen = false;
    labOpen = false;
    settingsOpen = true;
  }

  /** Redraws the selected strokes with the current pen (undoable). */
  function applyPen(): boolean {
    if (readonly || !liveSelection.length) return false;
    doc.restyle(liveSelection, $state.snapshot(activePen) as PenPreset);
    changed();
    return true;
  }

  /** Where the "Apply pen" button sits: just above the selection's top-right corner, on screen. */
  const applyAt: Vec | null = $derived.by(() => {
    const b = selectionRest;
    if (tool !== "lasso" || !b || drag || readonly) return null;
    const v = mode === "zoom" ? stripT : pageT;
    const area = mode === "zoom" ? stripLayout.strip! : layout.pageArea;
    const p = pageToScreen(v, { x: b.maxX, y: b.minY });
    return { x: Math.min(Math.max(p.x, area.x + 150), area.x + area.w - 4), y: Math.min(Math.max(p.y - 8, area.y + 36), area.y + area.h - 4) };
  });

  function insideSelection(p: Vec): boolean {
    const b = selectionRest;
    if (!b) return false;
    const pad = 6 / inputView.scale;
    return p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
  }

  function start(t: Gesture, s: RawSample) {
    input.freeze();
    inGesture = true;
    // Writing tucks the tools away.
    toolsOpen = false;
    if (t === "pan") {
      const v = input.view();
      pan = { screen: pageToScreen(v, s), scale: v.scale, box, cam };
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
      // Samples are mapped through the view frozen at pen-down, so go back to screen
      // pixels through it; the page follows the pen.
      const p = pageToScreen(input.view(), last);
      const dx = (p.x - pan.screen.x) / pan.scale;
      const dy = (p.y - pan.screen.y) / pan.scale;
      if (mode === "zoom") box = moveBox(pan.box, -dx, -dy, env);
      else setCam(clampCam(layout.pageArea, { ...pan.cam, x: pan.cam.x - dx, y: pan.cam.y - dy }));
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
    input.release();
    inGesture = false;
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
    if (!surface || overlayOpen) return;
    const el = surface;
    // Pointer events carry the Alt state too, so a missed keyup cannot leave panning stuck.
    const syncPan = (e: PointerEvent) => {
      for (const b of keys.pan) {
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
    // A pen tap on the page above the strip moves the box there; drags there do nothing.
    let tap: { id: number; x: number; y: number; t: number } | null = null;
    const onDown = (e: PointerEvent) => {
      syncPan(e);
      tap = null;
      const p = { x: e.clientX, y: e.clientY };
      if (mode === "zoom" && (e.pointerType === "pen" || e.pointerType === "mouse") && e.button === 0 && inRect(layout.pageArea, p)) {
        tap = { id: e.pointerId, ...p, t: e.timeStamp };
      }
    };
    const onUp = (e: PointerEvent) => {
      const down = tap;
      if (!down || e.pointerId !== down.id) return;
      tap = null;
      if (mode === "zoom" && isTap(down, { x: e.clientX, y: e.clientY, t: e.timeStamp })) {
        box = boxAtTap(box, screenToPage(pageT, down), env);
      }
    };
    const onCancel = () => (tap = null);
    // A read-only page (made by a newer pcnotes) can be panned but not written on.
    const accept = (cx: number, cy: number) => (!readonly || panHeld) && inRect(writingArea, { x: cx, y: cy });
    // Registered before the capture so Alt is known when the gesture starts.
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onHover);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    const detach = attachPenCapture(el, toPage, router, accept);
    return () => {
      // Pen Lab or Settings opened mid-stroke: finish the stroke instead of dropping it.
      router.abort();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onHover);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      detach();
    };
  });

  // ---------- keyboard ----------
  function run(a: ActionId | "escape"): boolean {
    // Settings and the Library close themselves on Esc; every other binding waits until they close.
    if (settingsOpen || blocked) return false;
    if (labOpen) {
      if (a === "escape" || a === "penLab") {
        labOpen = false;
        return true;
      }
      if (a === "settings") {
        openSettings();
        return true;
      }
      return false;
    }
    switch (a) {
      case "undo":
        if (!readonly && doc.undo()) changed();
        return true;
      case "redo":
        if (!readonly && doc.redo()) changed();
        return true;
      case "library":
        closeQuickEdit();
        toolsOpen = false;
        onlibrary();
        return true;
      case "toggleMode":
        // Finish a stroke in progress in the mode it started in.
        router.abort();
        mode = mode === "zoom" ? "whole" : "zoom";
        if (mode === "whole") scrollY = Math.max(0, box.y - spacing * 3);
        return true;
      case "penLab":
        openLab();
        return true;
      case "settings":
        openSettings();
        return true;
      case "showTools":
        if (toolsOpen || quick) {
          closeQuickEdit();
          toolsOpen = false;
        } else toolsOpen = true;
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
        const id = slotId(settings.current.tools.pinned, Number(a.slice(4)));
        if (id) pickTool(id);
        return true;
      }
      case "eraser":
        setTool(tool === "eraser" ? "pen" : "eraser");
        return true;
      case "lasso":
        setTool(tool === "lasso" ? "pen" : "lasso");
        return true;
      case "applyPen":
        return applyPen();
      case "deleteSelection":
        if (readonly || !liveSelection.length) return false;
        doc.remove(liveSelection);
        selection = [];
        changed();
        return true;
      case "escape":
        if (liveSelection.length) selection = [];
        else setTool("pen");
        return true;
      case "advance":
        if (mode === "zoom") box = advance(box, writing.advanceStep, env);
        else scrollY += (0.5 * layout.pageArea.h) / pageT.scale;
        return true;
      case "newLine":
        if (mode === "zoom") box = newLine(box, env);
        return mode === "zoom";
      case "zoomIn":
      case "zoomOut":
        if (mode === "zoom") box = setLines(box, box.lines + (a === "zoomIn" ? -0.2 : 0.2), env);
        else {
          const area = layout.pageArea;
          setCam(zoomAt(area, cam, a === "zoomIn" ? 1.25 : 0.8, { x: area.x + area.w / 2, y: area.y + area.h / 2 }));
        }
        return true;
      case "moveLeft":
      case "moveRight":
      case "moveUp":
      case "moveDown": {
        const dx = a === "moveLeft" ? -0.3 : a === "moveRight" ? 0.3 : 0;
        const dy = a === "moveUp" ? -1 : a === "moveDown" ? 1 : 0;
        if (mode === "zoom") box = moveBox(box, dx * box.w, dy * spacing, env);
        else setCam(panBy(layout.pageArea, cam, dx * layout.pageArea.w, dy * spacing * 2 * pageT.scale));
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
      inPopover: e.target instanceof Element && e.target.closest("[role=dialog]") !== null,
    };
  }

  function onKey(e: KeyboardEvent) {
    // Something covers the notebook: its keys (Enter, Space…) belong to that, not to writing.
    if (blocked) return;
    const a = resolveKey(keys, keyInput(e));
    if (a === "pan") {
      // Held for panning; keep the browser from treating it as a menu key.
      panHeld = true;
      e.preventDefault();
      return;
    }
    if (a && (run(a) || mustPrevent(a))) e.preventDefault();
  }

  function onWheel(e: WheelEvent) {
    // Ctrl+wheel is also what a touchpad pinch sends: never let the webview zoom the whole UI.
    if (e.ctrlKey) e.preventDefault();
    if (overlayOpen) return;
    const factor = e.ctrlKey ? wheelZoomFactor(e.deltaY, e.deltaMode) : 1;
    if (mode === "whole") {
      const area = layout.pageArea;
      if (e.ctrlKey) setCam(zoomAt(area, cam, factor, { x: e.clientX, y: e.clientY }));
      else {
        const px = e.deltaMode === 0 ? 1 : 40;
        // Shift turns a mouse wheel sideways; a touchpad sends deltaX itself.
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        setCam(panBy(area, cam, dx * px, dy * px));
      }
      e.preventDefault();
    } else if (e.ctrlKey) box = setLines(box, box.lines / factor, env);
    else box = moveBox(box, 0, Math.sign(e.deltaY) * spacing, env);
  }

  onMount(() => {
    const onResize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
    };
    window.addEventListener("resize", onResize);
    // Not passive: Ctrl+wheel / pinch must be able to cancel the webview's own zoom.
    window.addEventListener("wheel", onWheel, { passive: false });
    const onKeyUp = (e: KeyboardEvent) => {
      if (!keys.pan.some((b) => matches(b, keyInput(e)))) return;
      panHeld = false;
      e.preventDefault();
    };
    const onBlur = () => (panHeld = false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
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
    const path = lassoPath, t = tool, h = penWriting ? hover : null, r = eraserRadius, d = drag, moving = movingStrokes;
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

  /** The page: the red frame showing what the strip shows, and where the pen is in it. */
  const pageOverlay = $derived.by(() => {
    const b = box, h = penWriting ? hover : null, extra = toolOverlay;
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

  /** The strip: the faint advance zone at its right end, and the crosshair. */
  const stripOverlay = $derived.by(() => {
    const b = box, zone = writing.advanceZone, h = penWriting ? hover : null, t = tool, extra = toolOverlay;
    return (ctx: CanvasRenderingContext2D, v: ViewTransform) => {
      ctx.fillStyle = "rgba(214, 69, 61, 0.06)";
      ctx.fillRect(b.x + (1 - zone) * b.w, b.y, zone * b.w, b.h);
      if (h && t !== "eraser") crosshair(ctx, v, h);
      extra(ctx, v);
    };
  });

  const wholeOverlay = $derived.by(() => {
    const h = penWriting ? hover : null, t = tool, extra = toolOverlay;
    return (ctx: CanvasRenderingContext2D, v: ViewTransform) => {
      if (h && t !== "eraser") crosshair(ctx, v, h);
      extra(ctx, v);
    };
  });
</script>

<div class="notebook">
  {#if mode === "zoom"}
    <PageView paper={settings.current.paper} {prepared} version={docVersion} view={pageT} {live} {fade} selection={selectionBox} overlay={pageOverlay} />
    <PageView paper={settings.current.paper} {prepared} version={docVersion} view={stripT} {live} {fade} selection={selectionBox} overlay={stripOverlay} frame />
  {:else}
    <PageView paper={settings.current.paper} {prepared} version={docVersion} view={pageT} {live} {fade} selection={selectionBox} overlay={wholeOverlay} />
  {/if}
  <StatusCorner {title} error={saveError} {readonly} show={settings.current.appearance.showStatus} />
  <div class="margin" style:width="{layout.column.x}px" style:height="{layout.pageArea.y + layout.pageArea.h}px">
    <ToolMargin
      tools={marginTools}
      {currentId}
      open={toolsOpen || quick !== null}
      tuckDelayMs={settings.current.appearance.tuckDelayMs}
      onpick={pickTool}
      onreselect={reselectTool}
      onopenchange={(o) => (toolsOpen = o)}
      onlab={() => openLab()}
      onsettings={openSettings}
      {onlibrary}
    />
  </div>
  {#if applyAt}
    <button
      type="button"
      class="apply-pen"
      style:left="{applyAt.x}px"
      style:top="{applyAt.y}px"
      title="Redraw the selected strokes with this pen"
      onpointerdown={(e) => e.preventDefault()}
      onclick={applyPen}
    >
      <span class="swatch" style:background={activePen.color}></span>Apply {activePen.name}
    </button>
  {/if}
  {#if quick}
    <div class="quick" style:left="{layout.column.x + 6}px" style:top="{Math.max(8, Math.min(quick.at.y - 30, vh - (quick.kind === 'pen' ? 250 : 170)))}px">
      <QuickEdit
        kind={quick.kind}
        color={activePen.color}
        size={quick.kind === "pen" ? activePen.size : eraserRadius}
        recent={settings.current.tools.recentColors}
        onchange={quickChange}
        onclose={closeQuickEdit}
      />
    </div>
  {/if}
  <!-- One input surface over the window; strokes start only in the writing area. -->
  <div
    class="surface"
    class:zoom={mode === "zoom"}
    class:whole={mode === "whole"}
    class:writing={penWriting}
    class:panning={panHeld}
    class:grabbing={pan !== null}
    bind:this={surface}
  ></div>

  {#if labOpen}
    <div class="lab">
      <PenLab {store} onstorechange={storeChanged} onclose={() => (labOpen = false)} initialId={labPenId} />
    </div>
  {/if}
  {#if settingsOpen}
    <div class="settings-layer">
      <Settings {settings} {store} version={storeVersion} activeId={activePenId} onquickedit={quickEdit} onstorechange={storeChanged} onopenlab={openLab} {notesFolder} {onchangefolder} onclose={() => (settingsOpen = false)} />
    </div>
  {/if}
</div>

<style>
  .notebook {
    position: fixed;
    inset: 0;
    background: var(--bg);
    overflow: hidden;
  }
  .surface {
    position: absolute;
    inset: 0;
    z-index: 2;
  }
  /* Over the strip the app draws its own crosshair; elsewhere a normal pointer. */
  .surface.zoom.writing {
    cursor: none;
  }
  .surface.whole.writing {
    cursor: crosshair;
  }
  .surface.whole.writing.panning {
    cursor: grab;
  }
  .surface.whole.grabbing {
    cursor: grabbing;
  }
  /* The left margin above the strip; over the input surface so it takes its own taps. */
  .margin {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 4;
  }
  .quick {
    position: absolute;
    z-index: 5;
  }
  /* Bottom-right corner sits at the point given, so it never covers the selection. */
  .apply-pen {
    position: absolute;
    z-index: 5;
    transform: translate(-100%, -100%);
    display: flex;
    align-items: center;
    gap: 0.4rem;
    white-space: nowrap;
    background: var(--panel);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  }
  .apply-pen .swatch {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 50%;
    border: 1px solid var(--line);
  }
  .lab,
  .settings-layer {
    position: fixed;
    inset: 0;
    z-index: 10;
  }
</style>
