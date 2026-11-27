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
  import { folioDate } from "../../paper/sheetPaint";
  import type { PresetStore } from "../../pens/store";
  import { LIMITS } from "../../settings/defaults";
  import type { ToolKind } from "../../settings/types";
  import { COLORS, FONTS } from "../../styles/tokens";
  import { isWriting, pushCustomInk, setSlotInk, setSlotWidth, TOOL_LABELS } from "../../tools/slots";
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
  import { load, save } from "../storage";
  import { NotebookController } from "./controller.svelte";
  import InkPicker from "./InkPicker.svelte";
  import { paintPageOverlay, paintStripOverlay, paintTools, paintNib, type OverlayState } from "./overlays";
  import PageNavigator from "./PageNavigator.svelte";
  import SheetView, { type SheetPaint } from "./SheetView.svelte";
  import ToolDock from "./ToolDock.svelte";
  import ToolOptions from "./ToolOptions.svelte";
  import ToolRail, { RAIL_HEIGHT } from "./ToolRail.svelte";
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
    onopen(what: "settings" | "penLab"): void;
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
    header: {
      eyebrow: p.noteTitle,
      subject: p.course.name,
      date: folioDate(new Date(p.noteCreated)),
      folio: `p. ${ctl.sheet + 1}`,
    },
    scale: 1,
    fonts: { ui: FONTS.ui, serif: FONTS.serif },
  });

  const overlayState: OverlayState = $derived({
    theme,
    box: ctl.box,
    hover: ctl.penWriting ? ctl.hover : null,
    tool: ctl.tool,
    eraserRadius: ctl.eraserRadius,
    lassoPath: ctl.lassoPath,
    drag: ctl.drag,
    moving: ctl.drag ? ctl.prepared.filter((x) => ctl.liveSelection.includes(x.id)) : [],
    pitch: ctl.pitch,
    advanceZone: s.writing.advanceZone,
    cursor: s.appearance.cursor,
  });
  const pageOverlay = $derived.by(() => {
    const o = overlayState;
    if (ctl.strip) return (ctx: CanvasRenderingContext2D, v: Parameters<typeof paintTools>[1]) => paintPageOverlay(ctx, v, o);
    return (ctx: CanvasRenderingContext2D, v: Parameters<typeof paintTools>[1]) => {
      paintNib(ctx, v, o);
      paintTools(ctx, v, o);
    };
  });
  const stripOverlay = $derived.by(() => {
    const o = overlayState, b = ctl.box;
    return (ctx: CanvasRenderingContext2D, v: Parameters<typeof paintTools>[1]) => paintStripOverlay(ctx, v, o, b.y + BASELINE * b.h);
  });
  const local = <T extends { rect: { x: number; y: number; w: number; h: number } }>(v: T): T => ({ ...v, rect: { ...v.rect, x: 0, y: 0 } });

  // ---------- tools ----------
  let picker: { anchor: Anchor; kind: ToolKind } | null = $state(null);
  /** The eraser's or lasso's options, open beside it. */
  let toolOpts: { kind: "eraser" | "lasso"; anchor: Anchor; placement: "right" | "above" } | null = $state(null);
  function setInk(ink: InkRef) {
    const t = ctl.applyKind ?? ctl.tool;
    if (!isWriting(t)) return;
    p.settings.update((x) => {
      x.tools = setSlotInk(x.tools, t, ink);
      if (ink.startsWith("#")) x.tools = pushCustomInk(x.tools, ink);
    });
  }
  function setWidth(mm: number) {
    const t = ctl.applyKind ?? ctl.tool;
    if (!isWriting(t) && t !== "eraser") return;
    p.settings.update((x) => {
      x.tools = setSlotWidth(x.tools, t, mm);
    });
  }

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
    // Wheel over the page map scrolls its list instead.
    if (t?.closest(".map .list")) return;
    ctl.wheel(e);
    if (!ctl.strip) e.preventDefault();
  }

  onMount(() => {
    const onResize = () => ctl.resize(window.innerWidth, window.innerHeight);
    window.addEventListener("resize", onResize);
    window.addEventListener("wheel", onWheel, { passive: false });
    const onKeyUp = (e: KeyboardEvent) => {
      if (!keys.pan.some((b) => matches(b, keyInput(e)))) return;
      ctl.panHeld = false;
      e.preventDefault();
    };
    const onBlur = () => (ctl.panHeld = false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    void document.fonts.ready.then(() => fontsVersion++);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  });

  const sheetRect = $derived(ctl.sheetRect);
  const below = $derived(Math.min(2, ctl.sheets - ctl.sheet - 1));
  const advanceKey = $derived(keys.advance[0]?.key === " " ? "Space" : (keys.advance[0]?.key ?? "Space"));
  const applyLabel = $derived(TOOL_LABELS[ctl.applyKind ?? ctl.lastWriting]);
</script>

<div class="desk" class:focus={ctl.focus}>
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
      selection={ctl.selectionBox}
      selectionColor={C.oxblood}
      overlay={pageOverlay}
    />
  </div>

  {#if layout.strip}
    <div class="clip strip-clip" style:left="{layout.strip.x}px" style:top="{layout.strip.y}px" style:width="{layout.strip.w}px" style:height="{layout.strip.h}px">
      <SheetView view={local(ctl.stripT)} sheet={ctl.bounds} prepared={ctl.prepared} version={ctl.docVersion} {paint} {fontsVersion} live={ctl.live} fade={ctl.fade} selection={ctl.selectionBox} selectionColor={C.oxblood} overlay={stripOverlay} />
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
        <div class="zoomed" style:zoom={k * Math.min(1, layout.rail.h / (RAIL_HEIGHT * k))}>
          <ToolRail
            tools={s.tools}
            active={ctl.tool}
            applyKind={ctl.applyKind}
            onpick={(t) => ctl.pick(t)}
            onink={setInk}
            onwidth={setWidth}
            oncustomink={(el) => (picker = { anchor: anchorOf(el), kind: ctl.applyKind ?? ctl.tool })}
            onlab={() => ctl.run("penLab")}
            onoptions={(kind, el) => (toolOpts = { kind, anchor: anchorOf(el), placement: "right" })}
          />
        </div>
      </div>
    {/if}
    {#if layout.nav}
      <div class="chrome" style:left="{layout.nav.x}px" style:top="{layout.nav.y}px">
        <div class="zoomed" style:zoom={k}>
          <PageNavigator
            size={ctl.doc.size}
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
          active={ctl.tool}
          applyKind={ctl.applyKind}
          folded={!ctl.dockOpen}
          onpick={(t) => ctl.pick(t)}
          onink={setInk}
          onwidth={setWidth}
          oncustomink={(el) => (picker = { anchor: anchorOf(el), kind: ctl.applyKind ?? ctl.tool })}
          onlab={() => ctl.run("penLab")}
          onoptions={(kind, el) => (toolOpts = { kind, anchor: anchorOf(el), placement: "above" })}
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

  {#if ctl.applyAt}
    <button
      type="button"
      class="apply chrome"
      style:left="{ctl.applyAt.x}px"
      style:top="{ctl.applyAt.y}px"
      title="Redraw the selected strokes with this pen"
      onpointerdown={(e) => e.preventDefault()}
      onclick={() => ctl.applyPen()}
    >
      Apply {applyLabel}
    </button>
  {/if}
</div>

{#if toolOpts?.kind === "eraser"}
  <ToolOptions
    kind="eraser"
    anchor={toolOpts.anchor}
    placement={toolOpts.placement}
    mode={s.tools.eraserMode}
    onmode={(m) => ctl.setEraserMode(m)}
    canClear={!ctl.readonly && ctl.doc.strokes.length > 0}
    onclear={() => ctl.clearSheet()}
    onclose={() => (toolOpts = null)}
  />
{:else if toolOpts?.kind === "lasso"}
  <ToolOptions
    kind="lasso"
    anchor={toolOpts.anchor}
    placement={toolOpts.placement}
    mode={s.tools.lassoMode}
    onmode={(m) => ctl.setLassoMode(m)}
    onclose={() => (toolOpts = null)}
  />
{/if}

{#if picker && isWriting(picker.kind)}
  <InkPicker
    anchor={picker.anchor}
    tool={TOOL_LABELS[picker.kind]}
    current={s.tools.slots[picker.kind].ink}
    custom={s.tools.customInks}
    {theme}
    onpick={(ink) => {
      setInk(ink);
      picker = null;
    }}
    onclose={() => (picker = null)}
  />
{/if}
{#if menu}
  <Menu items={menuItems} anchor={menu} label="Note" align="start" onclose={() => (menu = null)} />
{/if}

<style>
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
  .apply {
    transform: translate(-100%, -100%);
    display: inline-flex;
    align-items: center;
    height: 32px;
    padding: 0 var(--space-4);
    border-radius: var(--radius-pill);
    border: 1px solid var(--line);
    background: var(--paper);
    color: var(--ui-ink);
    font: 500 13px/18px var(--font-ui);
    box-shadow: var(--shadow-pop);
    white-space: nowrap;
  }
  .apply:hover {
    background: var(--paper-shade);
  }
</style>
