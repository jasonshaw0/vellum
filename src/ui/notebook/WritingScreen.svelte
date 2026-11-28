<script lang="ts">
  // The writing screen: the desk with the top bar, the tool case, the page and its map; the
  // writing strip when it is out (M); Focus (F) shows the page alone with a small floating
  // toolbar. Behaviour lives in NotebookController; this wires it to the DOM.
  import { onMount, untrack, type Snippet } from "svelte";
  import { isTauri } from "@tauri-apps/api/core";
  import type { InkRef } from "../../ink/inks";
  import { attachPenCapture } from "../../input/capture";
  import { heldFromPointer, matches } from "../../keys/binding";
  import type { NoteMenuAction } from "../../notes/actions";
  import type { Course } from "../../notes/library";
  import type { PageSession } from "../../notes/pageSession";
  import type { PresetStore } from "../../pens/store";
  import { LIMITS } from "../../settings/defaults";
  import { MAX_TOOLS } from "../../settings/defaults";
  import type { EraserItem, LassoItem, ShapeItem } from "../../settings/types";
  import { pageToScreen, screenToPage } from "../../view/mapper";
  import ShapeOptions from "./ShapeOptions.svelte";
  import AxesOptions from "./AxesOptions.svelte";
  import { axesSteps } from "../../doc/axes";
  import { COLORS, FONTS } from "../../styles/tokens";
  import {
    addItem,
    duplicateItem,
    clampWidth,
    hasInk,
    isEraser,
    isLasso,
    isPen,
    isShape,
    itemById,
    itemLabel,
    moveItem,
    pushCustomInk,
    removeItem,
    setItemInk,
    setItemWidth,
    TOOL_KINDS,
    TOOL_LABELS,
    updateItem,
  } from "../../tools/slots";
  import { mustPrevent, resolveKey } from "../../view/keys";
  import { inRect } from "../../view/layout";
  import { BASELINE } from "../../view/zoomBox";
  import WindowControls from "../app/WindowControls.svelte";
  import { dragFromBar } from "../app/window";
  import IconButton from "../kit/IconButton.svelte";
  import Menu, { type MenuItem } from "../kit/Menu.svelte";
  import { anchorOf, type Anchor } from "../kit/Popover.svelte";
  import { overlays } from "../overlay/stack.svelte";
  import type { SettingsStore } from "../settings/store.svelte";
  import { pickFiles } from "../files";
  import { load, save } from "../storage";
  import { NotebookController } from "./controller.svelte";
  import InkPicker from "./InkPicker.svelte";
  import { paintPageOverlay, paintSelection, paintSpace, paintStripOverlay, paintTools, paintNib, type OverlayState } from "./overlays";
  import PageNavigator from "./PageNavigator.svelte";
  import SheetView, { type SheetPaint } from "./SheetView.svelte";
  import ToolDock from "./ToolDock.svelte";
  import ToolOptions from "./ToolOptions.svelte";
  import ToolRail, { railHeight } from "./ToolRail.svelte";
  import TopBar from "./TopBar.svelte";
  import WritingStrip from "./WritingStrip.svelte";

  interface Props {
    settings: SettingsStore;
    pens: PresetStore;
    page: PageSession;
    course: Course;
    noteTitle: string;
    noteCreated: string;
    /** Other courses a note can move to. */
    courses: Course[];
    saveError: string | null;
    savedAt: string;
    /** App-level things cover the notebook (Library, a dialog): keys wait, the pen is a pointer. */
    blocked: boolean;
    onopen(what: "settings" | "penLab" | "calculator"): void;
    onnote(a: NoteMenuAction): void;
    /** The notebooks sidebar's contents (the App owns the notebooks). */
    sidebar: Snippet;
    /** The open note is gone: the sidebar stays out until another is open. */
    forceSidebar: boolean;
  }
  let p: Props = $props();

  const ctl = new NotebookController({
    doc: untrack(() => p.page.doc),
    readonly: untrack(() => p.page.readonly),
    settings: untrack(() => p.settings),
    pens: untrack(() => p.pens),
    storage: { load, save },
    changed: () => p.page.changed(),
    open: (w) => p.onopen(w),
    viewport: { w: window.innerWidth, h: window.innerHeight },
    loadAsset: (name) => untrack(() => p.page).readAsset(name),
    saveAsset: (name, data) => untrack(() => p.page).saveAsset(name, data),
  });

  const s = $derived(p.settings.current);
  const theme = $derived(s.appearance.theme);
  const C = $derived(COLORS[theme]);
  const layout = $derived(ctl.layout);
  const k = $derived(layout.k);
  /** Overlays, Library, dialogs: the notebook is a pointer then, and its keys wait. */
  const covered = $derived(p.blocked || overlays.blocking);

  // Box size follows the strip's shape and the line spacing.
  $effect(() => {
    void [ctl.env.aspect, ctl.env.spacing, ctl.env.top];
    untrack(() => ctl.syncEnv());
  });

  // With the open note gone, the sidebar is the way to another one.
  $effect(() => {
    if (p.forceSidebar) untrack(() => ctl.setSidebar(true));
  });

  // ---------- paint ----------
  let fontsVersion = $state(0);
  const paint: SheetPaint = $derived({
    theme,
    spec: { pattern: s.paper.pattern, pitch: s.paper.pitch, marginLine: s.paper.marginLine, lineStrength: s.paper.lineStrength },
    colors: {
      paper: s.paper.paperColor === "auto" ? C.paper : s.paper.paperColor,
      rule: s.paper.lineColor === "auto" ? C.rule : s.paper.lineColor,
      margin: C["rule-margin"],
      eyebrow: C.oxblood,
      folio: C["ui-muted"],
    },
    // The note's title, notebook, date and page number are in the top bar and page map.
    header: null,
    scale: 1,
    fonts: { ui: FONTS.ui, serif: FONTS.serif },
  });

  /** Space mode: the guide under the pen, then the drag (the content below painted where it lands). */
  const spaceOverlay = $derived.by(() => {
    const d = ctl.space;
    const guide = d || ctl.penWriting ? ctl.spaceGuide : null;
    if (guide === null) return null;
    const dy = new Map(d?.moves.map((m) => [m.id, m.dy]));
    const moving = d ? ctl.prepared.flatMap((p) => (dy.has(p.id) ? [{ p, dy: dy.get(p.id)! }] : [])) : [];
    return { guide, target: d ? d.target : null, moving, top: ctl.bounds.top, bottom: ctl.bounds.bottom };
  });
  const overlayState: OverlayState = $derived({
    theme,
    paper: paint.colors.paper,
    hoverOn: ctl.hoverOn,
    stripGuide: s.writing.stripGuide,
    box: ctl.box,
    hover: ctl.penWriting ? ctl.hover : null,
    tool: ctl.tool,
    eraserRadius: ctl.eraserRadius,
    lassoPath: ctl.lassoPath,
    drag: ctl.drag,
    frame: ctl.selectionFrame,
    moving: ctl.drag ? ctl.prepared.filter((x) => ctl.liveSelection.includes(x.id)) : [],
    pitch: ctl.pitch,
    advanceZone: s.writing.advanceZone,
    handles: ctl.handles,
    cursor: s.appearance.cursor,
    space: spaceOverlay,
  });
  const pageOverlay = $derived.by(() => {
    const o = overlayState;
    return (ctx: CanvasRenderingContext2D, v: Parameters<typeof paintTools>[1]) => {
      if (ctl.strip) paintPageOverlay(ctx, v, o);
      paintSpace(ctx, v, o);
      paintSelection(ctx, v, o);
      // The pen can write on the page with the strip out too: its cursor and tools show here
      // when it is over the page.
      if (o.hoverOn !== "strip") {
        paintNib(ctx, v, o);
        paintTools(ctx, v, o);
      }
    };
  });
  const stripOverlay = $derived.by(() => {
    const o = overlayState, b = ctl.box;
    return (ctx: CanvasRenderingContext2D, v: Parameters<typeof paintTools>[1]) => paintStripOverlay(ctx, v, o, b.y + BASELINE * b.h);
  });
  const local = <T extends { rect: { x: number; y: number; w: number; h: number } }>(v: T): T => ({ ...v, rect: { ...v.rect, x: 0, y: 0 } });

  // ---------- tools ----------
  /** The ink picker, for a pen (by id). */
  let picker: { anchor: Anchor; id: string } | null = $state(null);
  /** An eraser's or lasso's options, open beside it. */
  let toolOpts: { id: string; anchor: Anchor; placement: "right" | "above" } | null = $state(null);
  /** A tool's menu (right-click) or the add-a-tool menu. */
  let toolMenu: { anchor: Anchor; items: MenuItem[]; label: string } | null = $state(null);
  /** The tool the case's stepper and inks act on: the pen Apply would use, or the one in hand. */
  const shownId = $derived(ctl.applyItem?.id ?? ctl.activeId);
  const newId = () => `tool-${crypto.randomUUID().slice(0, 8)}`;
  function editTools(fn: (t: typeof s.tools) => typeof s.tools) {
    p.settings.update((x) => {
      x.tools = fn($state.snapshot(x.tools) as typeof s.tools);
    });
  }
  /** With the shape tool, a picked shape takes the ink and width too. */
  const shapePicked = $derived(ctl.tool === "shape" && ctl.editShape !== null);
  function setInk(ink: InkRef) {
    const id = shownId;
    editTools((t) => {
      const next = setItemInk(t, id, ink);
      return ink.startsWith("#") ? pushCustomInk(next, ink) : next;
    });
    if (shapePicked) ctl.editShapeStyle({ ink });
  }
  function setWidth(mm: number) {
    const id = shownId;
    editTools((t) => setItemWidth(t, id, mm));
    if (shapePicked) ctl.editShapeStyle({ mm: clampWidth("shape", mm) });
  }
  function setShapeTool(it: ShapeItem) {
    const before = itemById(s.tools, it.id);
    editTools((t) => updateItem(t, it.id, () => it));
    // Fill changes the picked shape as well (the shape buttons only choose what comes next).
    if (shapePicked && before && isShape(before) && it.fill !== before.fill) ctl.editShapeStyle({ fill: it.fill });
  }
  const addItems = (): MenuItem[] =>
    TOOL_KINDS.map((k) => ({
      label: TOOL_LABELS[k],
      onselect: () => {
        ctl.router.abort();
        editTools((t) => addItem(t, k, newId()));
      },
    }));
  // Removing tools from the case: each tool wears a × until Done (or Esc).
  let editingCase = $state(false);
  $effect(() => {
    if (!editingCase) return;
    // The stack reads its own list when pushing: keep that out of this effect.
    return untrack(() => overlays.push(() => (editingCase = false), { modal: false }));
  });
  function removeTool(id: string) {
    ctl.router.abort();
    editTools((x) => removeItem(x, id));
  }
  /** The ⋯ menu in the case: things to do that aren't tools. Features add their entries here. */
  function moreItems(): MenuItem[] {
    return [
      { label: "Insert image…", icon: "page-plus", disabled: ctl.readonly, onselect: insertImage },
      { label: "Insert or remove space", icon: "space", disabled: ctl.readonly, onselect: () => ctl.startSpace() },
      { label: "Export PDF…", icon: "page-out", onselect: () => p.onnote({ kind: "exportPdf" }) },
    ];
  }
  function openMore(el: HTMLElement) {
    toolMenu = { anchor: anchorOf(el), label: "More", items: moreItems() };
  }
  /** Picks picture files and places them in the middle of the view. */
  async function insertImage() {
    for (const [i, f] of (await pickFiles("image/*", true)).entries()) {
      const pic = await readPicture(f);
      if (!pic) continue;
      const a = ctl.layout.pageArea;
      const at = screenToPage(ctl.pageT, { x: a.x + a.w / 2 + i * 24, y: a.y + a.h / 2 + i * 24 });
      await ctl.pasteImage(pic.data, pic.mime, pic.w, pic.h, at);
    }
  }
  function openAdd(el: HTMLElement) {
    toolMenu = { anchor: anchorOf(el), label: "Add a tool", items: addItems() };
  }
  function openToolMenu(id: string, el: HTMLElement) {
    const tools = s.tools;
    const t = itemById(tools, id);
    if (!t) return;
    const i = tools.items.indexOf(t);
    const full = tools.items.length >= MAX_TOOLS;
    toolMenu = {
      anchor: anchorOf(el),
      label: itemLabel(tools, t),
      items: [
        isPen(t)
          ? { label: "Tune in the Pen Lab", icon: "tune", onselect: () => (ctl.setTool(id), ctl.run("penLab")) }
          : { label: "Options", icon: "sliders", onselect: () => (ctl.setTool(id), (toolOpts = { id, anchor: anchorOf(el), placement: ctl.focus ? "above" : "right" })) },
        { label: "Duplicate", icon: "copy", disabled: full, onselect: () => editTools((x) => duplicateItem(x, id, newId())) },
        { label: "Move up", icon: "chevron-up", disabled: i === 0, onselect: () => editTools((x) => moveItem(x, id, i - 1)) },
        { label: "Move down", icon: "chevron-down", disabled: i === tools.items.length - 1, onselect: () => editTools((x) => moveItem(x, id, i + 1)) },
        { label: "Add a tool", icon: "plus", disabled: full, submenu: addItems() },
        {
          label: "Remove from the case",
          icon: "trash",
          danger: true,
          divider: true,
          disabled: tools.items.length <= 1,
          onselect: () => {
            ctl.router.abort();
            editTools((x) => removeItem(x, id));
          },
        },
      ],
    };
  }
  const optsItem = $derived.by(() => {
    const t = toolOpts ? itemById(s.tools, toolOpts.id) : undefined;
    return t && (isEraser(t) || isLasso(t)) ? t : null;
  });
  const shapeOpts = $derived.by(() => {
    const t = toolOpts ? itemById(s.tools, toolOpts.id) : undefined;
    return t && isShape(t) ? t : null;
  });
  const pickerItem = $derived.by(() => {
    const t = picker ? itemById(s.tools, picker.id) : undefined;
    return t && hasInk(t) ? t : null;
  });
  /** The shape readout, on screen beside the pen. */
  const hintAt = $derived(ctl.shapeHint ? pageToScreen(ctl.inputView, ctl.shapeHint.at) : null);
  /** Space mode armed: what a drag will do, beside the pen. */
  const spaceTipAt = $derived(ctl.spaceArmed && !ctl.space && ctl.penWriting ? ctl.hoverScreen : null);

  // ---------- the axes panel: beside the picked axes (shape tool), or opened from the selection's menu ----------
  const axesPanel = $derived(ctl.axesPanel);
  const axesAnchor = $derived.by((): Anchor | null => {
    const s = axesPanel?.shape;
    if (!s) return null;
    const a = pageToScreen(ctl.pageT, { x: Math.min(s.a.x, s.b.x), y: Math.min(s.a.y, s.b.y) });
    const b = pageToScreen(ctl.pageT, { x: Math.max(s.a.x, s.b.x), y: Math.max(s.a.y, s.b.y) });
    return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
  });

  // ---------- the Focus toolbar: where it floats, and whether it is folded ----------
  const DOCK_KEY = "vellum.focus.dock";
  /** Its top-left as a share of the window, so it stays put when the window changes; null = home. */
  let dockPos: { fx: number; fy: number } | null = $state(null);
  let dockW = $state(0);
  let dockH = $state(0);
  let dragging: { fx: number; fy: number } | null = $state(null);
  try {
    const saved = JSON.parse(load(DOCK_KEY) ?? "null");
    if (saved && typeof saved.fx === "number" && typeof saved.fy === "number") dockPos = { fx: saved.fx, fy: saved.fy };
    if (saved?.folded === true) ctl.dockOpen = false;
  } catch {
    // home
  }
  function saveDock() {
    save(DOCK_KEY, JSON.stringify({ ...(dockPos ?? {}), folded: !ctl.dockOpen }));
  }
  // T folds and unfolds it too.
  $effect(() => {
    void ctl.dockOpen;
    untrack(saveDock);
  });
  /** Home: centred at the bottom, above the strip when it is out. */
  const dockHome = $derived({ x: (ctl.vw - dockW) / 2, y: (layout.strip ? layout.strip.y - 12 * k : ctl.vh - 24 * k) - dockH });
  const dockAt = $derived.by(() => {
    const p = dragging ?? dockPos;
    const x = p ? p.fx * ctl.vw : dockHome.x;
    const y = p ? p.fy * ctl.vh : dockHome.y;
    return { x: Math.max(8, Math.min(ctl.vw - dockW - 8, x)), y: Math.max(8, Math.min(ctl.vh - dockH - 8, y)) };
  });
  let dragFrom: { x: number; y: number } | null = null;
  function dragDock(dx: number, dy: number, done: boolean) {
    dragFrom ??= { ...dockAt };
    const fx = (dragFrom.x + dx) / ctl.vw, fy = (dragFrom.y + dy) / ctl.vh;
    if (done) {
      dragging = null;
      dragFrom = null;
      dockPos = { fx, fy };
      saveDock();
    } else dragging = { fx, fy };
  }

  // ---------- the strip's height (dragging its top edge) ----------
  let resizeFrom: number | null = null;
  function resizeStrip(dy: number, done: boolean) {
    resizeFrom ??= s.writing.stripHeight;
    const [lo, hi] = LIMITS.stripHeight;
    const h = Math.min(hi, Math.max(lo, resizeFrom - dy / ctl.vh));
    p.settings.update((x) => (x.writing.stripHeight = Math.round(h * 1000) / 1000));
    if (done) resizeFrom = null;
  }

  // ---------- note menu ----------
  let menu: Anchor | null = $state(null);
  const menuItems: MenuItem[] = $derived([
    { label: "Rename note", icon: "rename", hint: "F2", onselect: () => p.onnote({ kind: "rename" }), disabled: ctl.readonly },
    { label: "Duplicate note", icon: "copy", onselect: () => p.onnote({ kind: "duplicate" }), disabled: ctl.readonly },
    {
      label: "Move to notebook",
      icon: "move",
      disabled: ctl.readonly || p.courses.length < 2,
      submenu: p.courses.filter((c) => c.id !== p.course.id && !c.readonly).map((c) => ({ label: c.name, icon: "book" as const, onselect: () => p.onnote({ kind: "moveTo", courseId: c.id }) })),
    },
    { label: "Export PDF…", icon: "page-out", onselect: () => p.onnote({ kind: "exportPdf" }) },
    ...(isTauri() ? [{ label: "Show in notes folder", icon: "folder-open" as const, onselect: () => p.onnote({ kind: "reveal" }) }] : []),
    { label: "Delete note", icon: "trash", danger: true, divider: true, disabled: ctl.readonly, onselect: () => p.onnote({ kind: "delete" }) },
  ]);

  // ---------- input ----------
  let surface: HTMLDivElement | undefined = $state();
  const keys = $derived(s.keys);

  $effect(() => {
    if (!surface || covered) return;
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
    // Registered before the capture so the pan key is known when the gesture starts.
    el.addEventListener("pointerdown", syncPan);
    el.addEventListener("pointermove", onHover);
    el.addEventListener("pointerleave", onLeave);
    const detach = attachPenCapture(el, (x, y) => ctl.toPage(x, y), ctl.router, (x, y) => ctl.accept(x, y));
    return () => {
      // Something opened mid-stroke: finish the stroke instead of dropping it.
      ctl.router.abort();
      el.removeEventListener("pointerdown", syncPan);
      el.removeEventListener("pointermove", onHover);
      el.removeEventListener("pointerleave", onLeave);
      detach();
    };
  });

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
    if (e.key === "Shift") ctl.shiftHeld = true;
    if (covered || e.defaultPrevented) return;
    if (e.key === "F2" && !ctl.readonly) {
      p.onnote({ kind: "rename" });
      e.preventDefault();
      return;
    }
    const a = resolveKey(keys, keyInput(e));
    if (a === "pan") {
      ctl.panHeld = true;
      e.preventDefault();
      return;
    }
    if (a && (ctl.run(a) || mustPrevent(a))) e.preventDefault();
  }

  function onWheel(e: WheelEvent) {
    // Ctrl+wheel is also what a touchpad pinch sends: never let the webview zoom the whole UI.
    if (e.ctrlKey) e.preventDefault();
    if (covered) return;
    const t = e.target as Element | null;
    // Wheel over the page map scrolls its list instead; the calculator pans and zooms its own pad.
    if (t?.closest(".map .list, .calc")) return;
    ctl.wheel(e);
    if (!ctl.strip) e.preventDefault();
  }

  onMount(() => {
    const onResize = () => ctl.resize(window.innerWidth, window.innerHeight);
    window.addEventListener("resize", onResize);
    window.addEventListener("wheel", onWheel, { passive: false });
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") ctl.shiftHeld = false;
      if (!keys.pan.some((b) => matches(b, keyInput(e)))) return;
      ctl.panHeld = false;
      e.preventDefault();
    };
    const onBlur = () => {
      ctl.panHeld = false;
      ctl.shiftHeld = false;
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("paste", onPaste);
    window.addEventListener("blur", onBlur);
    void document.fonts.ready.then(() => fontsVersion++);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("blur", onBlur);
    };
  });

  const sheetRect = $derived(ctl.sheetRect);
  const below = $derived(Math.min(2, ctl.sheets - ctl.sheet - 1));
  const advanceKey = $derived(keys.advance[0]?.key === " " ? "Space" : (keys.advance[0]?.key ?? "Space"));
  /** The selection's menu (a tap on the selection opens it). */
  function selectionItems(): MenuItem[] {
    const pens = s.tools.items.filter(isPen);
    const ro = ctl.readonly;
    return [
      { label: "Copy", icon: "copy", hint: "Ctrl C", onselect: () => void ctl.copy() },
      { label: "Cut", icon: "trash", hint: "Ctrl X", disabled: ro, onselect: () => void ctl.cut() },
      { label: "Duplicate", icon: "copy", hint: "Ctrl D", disabled: ro, onselect: () => ctl.duplicate() },
      {
        label: "Restyle",
        icon: "pen",
        disabled: ro || !pens.length,
        submenu: pens.map((t) => ({ label: itemLabel(s.tools, t), onselect: () => ctl.restyleWith(t.id) })),
      },
      ...(ctl.selectionAxes ? [{ label: "Edit axes…", icon: "shape-axes" as const, onselect: () => void ctl.openAxesPanel() }] : []),
      { label: "Flip horizontal", icon: "move", disabled: ro, divider: true, onselect: () => ctl.flipSelection("x") },
      { label: "Flip vertical", icon: "move", disabled: ro, onselect: () => ctl.flipSelection("y") },
      { label: "Delete", icon: "trash", danger: true, divider: true, disabled: ro, onselect: () => ctl.run("deleteSelection") },
    ];
  }

  // ---------- pasting and dropping pictures ----------
  /** A picture file's bytes and size in pixels. */
  async function readPicture(file: Blob): Promise<{ data: Uint8Array; w: number; h: number; mime: string } | null> {
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const bmp = await createImageBitmap(file);
      const out = { data, w: bmp.width, h: bmp.height, mime: file.type || "image/png" };
      bmp.close();
      return out;
    } catch {
      return null;
    }
  }
  /** Ctrl+V lands here: a picture on the system clipboard wins (it is newer than a copy made in Vellum). */
  async function onPaste(e: ClipboardEvent) {
    if (covered || typing(e.target)) return;
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
    e.preventDefault();
    if (file) {
      const pic = await readPicture(file);
      if (pic) await ctl.pasteImage(pic.data, pic.mime, pic.w, pic.h);
    } else await ctl.paste();
  }
  function onDragOver(e: DragEvent) {
    if ([...(e.dataTransfer?.items ?? [])].some((i) => i.kind === "file")) e.preventDefault();
  }
  /** Pictures dropped on the page land where they were dropped. */
  async function onDrop(e: DragEvent) {
    const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith("image/"));
    if (!files.length) return;
    e.preventDefault();
    const at = screenToPage(ctl.pageT, { x: e.clientX, y: e.clientY });
    for (const [i, f] of files.entries()) {
      const pic = await readPicture(f);
      if (pic) await ctl.pasteImage(pic.data, pic.mime, pic.w, pic.h, { x: at.x + i * 24, y: at.y + i * 24 });
    }
  }
  const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA");
</script>

<div class="desk" class:focus={ctl.focus} role="presentation" ondragover={onDragOver} ondrop={onDrop}>
  <!-- The sheet lying on the desk, with the next ones peeking out beneath it. -->
  {#each { length: below } as _, i (i)}
    <div class="sheet-below" style:left="{sheetRect.x + 4 * (below - i)}px" style:top="{sheetRect.y + 5 * (below - i)}px" style:width="{sheetRect.w - 4 * (below - i)}px" style:height="{sheetRect.h}px"></div>
  {/each}
  <div class="sheet-shadow" style:left="{sheetRect.x}px" style:top="{sheetRect.y}px" style:width="{sheetRect.w}px" style:height="{sheetRect.h}px"></div>
  <div class="clip" style:left="{layout.pageArea.x}px" style:top="{layout.pageArea.y}px" style:width="{layout.pageArea.w}px" style:height="{layout.pageArea.h}px">
    <SheetView
      view={local(ctl.pageT)}
      sheet={ctl.bounds}
      prepared={ctl.prepared}
      version={ctl.docVersion}
      {paint}
      {fontsVersion}
      live={ctl.live}
      fade={ctl.fade}
     
      selectionColor={C.oxblood}
      overlay={pageOverlay}
    />
  </div>

  {#if layout.strip}
    <div class="clip strip-clip" style:left="{layout.strip.x}px" style:top="{layout.strip.y}px" style:width="{layout.strip.w}px" style:height="{layout.strip.h}px">
      <SheetView view={local(ctl.stripT)} sheet={ctl.bounds} prepared={ctl.prepared} version={ctl.docVersion} {paint} {fontsVersion} live={ctl.live} fade={ctl.fade} selectionColor={C.oxblood} overlay={stripOverlay} />
    </div>
  {/if}

  <!-- One input surface over the desk; strokes start only in the writing area. Chrome sits above it. -->
  <div class="surface" class:writing={ctl.penWriting && !ctl.overHandle} class:handle={ctl.overHandle} class:moving={ctl.boxDrag !== null} class:panning={ctl.panHeld} class:grabbing={ctl.pan !== null} bind:this={surface}></div>

  {#if layout.strip}
    <div class="chrome see-through" style:left="{layout.strip.x}px" style:top="{layout.strip.y}px" style:width="{layout.strip.w}px" style:height="{layout.strip.h}px">
      <div class="zoomed see-through" style:zoom={k} style:width="{layout.strip.w / k}px" style:height="{layout.strip.h / k}px">
        <WritingStrip
          line={ctl.line}
          zoom={ctl.stripZoom}
          onzoom={(z) => ctl.setZoomLines(ctl.box.lines * (ctl.stripZoom / z))}
          onadvance={() => ctl.run("advance")}
          {advanceKey}
          onresize={resizeStrip}
        />
      </div>
    </div>
  {/if}

  {#if !ctl.focus}
    <div class="chrome" style:left="0px" style:top="0px" style:width="{layout.topBar.w}px">
      <div class="zoomed" style:zoom={k} style:width="{layout.topBar.w / k}px">
        <TopBar
          course={p.course.name}
          note={p.noteTitle}
          strip={ctl.strip}
          sidebar={ctl.sidebar}
          saveState={p.saveError ? "error" : "saved"}
          savedAt={p.savedAt}
          saveError={p.saveError}
          readonly={ctl.readonly}
          onstrip={(on) => ctl.setStrip(on)}
          onfocus={() => ctl.setFocus(true)}
          onsidebar={() => ctl.run("library")}
          onsettings={() => ctl.run("settings")}
          oncalculator={() => ctl.run("calculator")}
          onnotemenu={(el) => (menu = anchorOf(el))}
        />
      </div>
    </div>
    {#if layout.sidebar}
      {@const sb = layout.sidebar}
      <div class="chrome sidebar" style:left="{sb.x}px" style:top="{sb.y}px" style:width="{sb.w / k}px" style:height="{sb.h / k}px" style:zoom={k}>
        {@render p.sidebar()}
      </div>
    {/if}
    {#if layout.rail}
      <div class="chrome" style:left="{layout.rail.x}px" style:top="{layout.rail.y}px">
        <!-- Shrinks to fit a short window (or one with the strip out). -->
        <div class="zoomed" style:zoom={k * Math.min(1, layout.rail.h / (railHeight(s.tools.items.length) * k))}>
          <ToolRail
            tools={s.tools}
            applyId={ctl.applyItem?.id ?? null}
            onpick={(id) => ctl.pick(id)}
            onink={setInk}
            onwidth={setWidth}
            oncustomink={(el) => (picker = { anchor: anchorOf(el), id: shownId })}
            onlab={() => ctl.run("penLab")}
            onoptions={(id, el) => (toolOpts = { id, anchor: anchorOf(el), placement: "right" })}
            onmenu={openToolMenu}
            onadd={openAdd}
            editing={editingCase}
            onedit={(on) => (editingCase = on)}
            onremove={removeTool}
            onmore={openMore}
          />
        </div>
      </div>
    {/if}
    {#if layout.nav}
      <div class="chrome" style:left="{layout.nav.x}px" style:top="{layout.nav.y}px">
        <div class="zoomed" style:zoom={k}>
          <PageNavigator
            layout={ctl.doc.layout}
            sheets={ctl.sheets}
            current={ctl.sheet}
            prepared={ctl.prepared}
            version={ctl.docVersion}
            {paint}
            visible={ctl.visibleSheet}
            width={layout.nav.w / k}
            height={layout.nav.h / k}
            ongo={(i) => ctl.goToSheet(i)}
            onscroll={(y) => ctl.scrollTo(y)}
          />
        </div>
      </div>
    {/if}
  {:else}
    <!-- Focus: the page alone. A thin top strip still drags the window; Esc or the button leaves. -->
    <div class="focus-top" role="presentation" style:height="{layout.pageArea.y}px" onpointerdown={dragFromBar}></div>
    <div class="chrome focus-corner">
      <div class="zoomed corner" style:zoom={k}>
        <IconButton icon="strip" label="Writing strip (M)" tone="bare" pressed={ctl.strip} size={36} onclick={() => ctl.setStrip(!ctl.strip)} />
        <IconButton icon="collapse" label="Leave Focus (F or Esc)" tone="bare" size={36} onclick={() => ctl.setFocus(false)} />
        <WindowControls />
      </div>
    </div>
    <div class="chrome" bind:clientWidth={dockW} bind:clientHeight={dockH} style:left="{dockAt.x}px" style:top="{dockAt.y}px">
      <div class="zoomed" style:zoom={k}>
        <ToolDock
          tools={s.tools}
          applyId={ctl.applyItem?.id ?? null}
          folded={!ctl.dockOpen}
          onpick={(id) => ctl.pick(id)}
          onink={setInk}
          onwidth={setWidth}
          oncustomink={(el) => (picker = { anchor: anchorOf(el), id: shownId })}
          onlab={() => ctl.run("penLab")}
          onoptions={(id, el) => (toolOpts = { id, anchor: anchorOf(el), placement: "above" })}
          onmenu={openToolMenu}
          editing={editingCase}
          onedit={(on) => (editingCase = on)}
          onremove={removeTool}
          onmore={openMore}
          onfold={(f) => {
            ctl.dockOpen = !f;
            saveDock();
          }}
          ondrag={dragDock}
          onhome={() => {
            dockPos = null;
            saveDock();
          }}
        />
      </div>
    </div>
  {/if}

</div>

{#if ctl.selectionMenuAt}
  <Menu
    items={selectionItems()}
    anchor={{ x: ctl.selectionMenuAt.x - 80, y: ctl.selectionMenuAt.y - 8, w: 160, h: 8 }}
    label="Selection"
    align="start"
    onclose={() => (ctl.selectionMenuAt = null)}
  />
{/if}

{#if spaceTipAt}
  <div class="shape-hint" style:left="{spaceTipAt.x + 14}px" style:top="{spaceTipAt.y - 34}px" aria-live="polite">
    <b>Drag down to insert space, up to remove it</b><span>Esc cancels</span>
  </div>
{/if}

{#if ctl.shapeHint && hintAt}
  <div class="shape-hint" style:left="{hintAt.x + 14}px" style:top="{hintAt.y - 34}px" aria-live="polite">
    <b>{ctl.shapeHint.text}</b>{#if ctl.shapeHint.snapped}<span>{ctl.shapeHint.snapped}</span>{/if}
  </div>
{/if}

{#if axesPanel?.shape.axes && axesAnchor}
  {@const id = axesPanel.id}
  <AxesOptions
    axes={axesPanel.shape.axes}
    steps={axesSteps(axesPanel.shape)}
    anchor={axesAnchor}
    readonly={ctl.readonly}
    pinned={ctl.tool === "shape"}
    onchange={(patch) => ctl.editAxes(id, patch)}
    onclose={() => ctl.closeAxesPanel()}
  />
{/if}

{#if toolOpts && shapeOpts}
  <ShapeOptions
    item={shapeOpts}
    title={itemLabel(s.tools, shapeOpts)}
    anchor={toolOpts.anchor}
    placement={toolOpts.placement}
    onchange={setShapeTool}
    onclose={() => (toolOpts = null)}
  />
{/if}

{#if toolOpts && optsItem}
  <ToolOptions
    item={optsItem}
    title={itemLabel(s.tools, optsItem)}
    anchor={toolOpts.anchor}
    placement={toolOpts.placement}
    onchange={(it: EraserItem | LassoItem) => editTools((t) => updateItem(t, it.id, () => it))}
    canClear={!ctl.readonly && ctl.doc.strokes.length > 0}
    onclear={() => ctl.clearSheet()}
    onclose={() => (toolOpts = null)}
  />
{/if}

{#if picker && pickerItem}
  <InkPicker
    anchor={picker.anchor}
    tool={itemLabel(s.tools, pickerItem)}
    current={pickerItem.ink}
    custom={s.tools.customInks}
    {theme}
    onpick={(ink) => {
      setInk(ink);
      picker = null;
    }}
    onclose={() => (picker = null)}
  />
{/if}
{#if toolMenu}
  <Menu items={toolMenu.items} anchor={toolMenu.anchor} label={toolMenu.label} align="start" onclose={() => (toolMenu = null)} />
{/if}
{#if menu}
  <Menu items={menuItems} anchor={menu} label="Note" align="start" onclose={() => (menu = null)} />
{/if}

<style>
  .shape-hint {
    position: fixed;
    z-index: 6;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: var(--radius-pill);
    background: var(--ui-ink);
    color: var(--paper);
    font: 500 12px/16px var(--font-ui);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  }
  .shape-hint span {
    color: var(--brass);
  }
  .shape-hint span::before {
    content: "·";
    margin-right: 6px;
    color: var(--paper);
    opacity: 0.6;
  }
  .desk {
    position: fixed;
    inset: 0;
    background: var(--desk);
    overflow: hidden;
  }
  .clip {
    position: absolute;
    overflow: hidden;
    pointer-events: none;
  }
  .strip-clip {
    border-radius: var(--radius-lg);
  }
  .sheet-shadow {
    position: absolute;
    border-radius: 2px;
    box-shadow: var(--shadow-page);
    pointer-events: none;
  }
  .sheet-below {
    position: absolute;
    border-radius: 2px;
    background: var(--paper);
    box-shadow: 0 1px 2px rgba(52, 42, 37, 0.08);
    filter: brightness(0.97);
    pointer-events: none;
  }
  .surface {
    position: absolute;
    inset: 0;
    z-index: 2;
  }
  /* Over the writing area the app draws its own nib cursor. */
  .surface.writing {
    cursor: none;
  }
  .surface.writing.panning {
    cursor: grab;
  }
  .surface.grabbing,
  .surface.moving {
    cursor: grabbing;
  }
  .surface.handle {
    cursor: grab;
  }
  .chrome {
    position: absolute;
    z-index: 3;
  }
  .chrome.sidebar {
    z-index: 4;
  }
  /* Only the strip's controls take the pen; the rest of its frame lets it through. */
  .see-through {
    pointer-events: none;
  }
  .focus-top {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    z-index: 3;
  }
  .focus-corner {
    top: 8px;
    right: 8px;
  }
  .corner {
    display: flex;
    align-items: center;
    gap: 4px;
  }
</style>
