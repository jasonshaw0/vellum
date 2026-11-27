// Everything the writing screen does, without the DOM: modes, the zoom box and sheets,
// tools, pen gestures, keys and the wheel. The screen component wires pointer events and
// canvases to it; tests drive it directly.
import { eraserHits, lassoSelect, selectionBounds } from "../../doc/hit";
import type { PageDoc } from "../../doc/pageDoc";
import { lastLine, sheetBounds, sheetOf, type SheetBounds } from "../../doc/sheets";
import { mmToUnits, PAGE_WIDTH } from "../../engine/constants";
import type { BBox, RawSample, Vec } from "../../engine/types";
import type { ActionId } from "../../keys/actions";
import type { PresetStore } from "../../pens/store";
import type { PenPreset } from "../../pens/types";
import { prepareStroke, StrokeCache, type PreparedStroke } from "../../render/prepared";
import type { Settings, ToolKind, ToolSettings, WritingKind } from "../../settings/types";
import { effectivePen, isWriting, slotKind } from "../../tools/slots";
import { gestureRouter, gestureView, type GestureRouter } from "../../view/gesture";
import { autoScale, deskLayout, inRect, type DeskLayout, type DeskMode } from "../../view/layout";
import { pageToScreen, screenToPage, type Rect, type ViewTransform } from "../../view/mapper";
import { camView, panBy, wheelZoomFactor, zoomAt, MAX_PAGE_ZOOM, MIN_PAGE_ZOOM, type PageCam } from "../../view/pageZoom";
import { stripView } from "../../view/strip";
import {
  advance,
  atLastLine,
  atLineEnd,
  BASELINE,
  boxAtTap,
  createBox,
  lineOf,
  moveBox,
  newLine,
  onLine,
  resizeBox,
  setLines,
  shouldAdvance,
  type BoxEnv,
  type ZoomBox,
} from "../../view/zoomBox";

/** What a pen gesture does: the tool in hand, or panning while the pan key is held. */
export type Gesture = ToolKind | "pan";

export interface ControllerDeps {
  doc: PageDoc;
  readonly: boolean;
  settings: { readonly current: Settings; update(fn: (s: Settings) => void): void };
  pens: PresetStore;
  storage: { load(key: string): string | null; save(key: string, value: string): void };
  /** The note changed: schedule a save. */
  changed(): void;
  /** Opens app-level things (the controller never shows them itself). */
  open(what: "library" | "settings" | "penLab"): void;
  /** Builds a drawable stroke; tests pass one that needs no canvas. */
  prepare?: (s: { raw: RawSample[]; pen: PenPreset; seed: number; id?: string }, final: boolean) => PreparedStroke;
  viewport: { w: number; h: number };
}

export const STORAGE = {
  mode: "vellum.view.mode",
  pageZoom: "vellum.view.pageZoom",
  box: (id: string) => `vellum.view.box.${id}`,
};

const num = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export class NotebookController {
  readonly doc: PageDoc;
  readonly readonly: boolean;
  #d: ControllerDeps;
  #cache: StrokeCache;
  #prepare: NonNullable<ControllerDeps["prepare"]>;

  // ---------- state ----------
  mode: DeskMode = $state("strip");
  /** The mode to return to when Focus ends. */
  #beforeFocus: "strip" | "whole" = "strip";
  vw = $state(1440);
  vh = $state(900);
  docVersion = $state(0);
  /** The sheet in view (0-based). */
  sheet = $state(0);
  box: ZoomBox = $state.raw({ x: 0, y: 0, w: 1, h: 1, lines: 1.6 });
  /** Strip and whole page: page scroll, in note coordinates. */
  scrollY = $state(0);
  /** Whole page and focus: free zoom and pan. */
  cam: PageCam = $state.raw({ zoom: 1, x: 0, y: 0 });
  /** Focus: the dock is out. */
  dockOpen = $state(true);

  live: PreparedStroke | null = $state.raw(null);
  /** Where the pen hovers, in screen pixels (kept so the cursor stays put when the view moves). */
  hoverScreen: Vec | null = $state.raw(null);
  inGesture = $state(false);
  selection: string[] = $state.raw([]);
  lassoPath: Vec[] = $state.raw([]);
  erasing: Set<string> = $state.raw(new Set());
  drag: { start: Vec; dx: number; dy: number } | null = $state.raw(null);
  panHeld = $state(false);
  pan: { screen: Vec; scale: number; box: ZoomBox; cam: PageCam; scrollY: number } | null = $state.raw(null);
  /** The writing tool last in hand (eraser and lasso toggles return to it). */
  lastWriting: WritingKind = $state("fountain");
  /** With a selection, picking a pen chooses what Apply uses instead of switching tools. */
  applyKind: WritingKind | null = $state(null);

  #current: { raw: RawSample[]; pen: PenPreset; seed: number } | null = null;
  #eraserPath: Vec[] = [];
  /** Box environment the box was last sized for. */
  #sizedFor: BoxEnv | null = null;

  readonly router: GestureRouter;
  readonly input: ReturnType<typeof gestureView>;

  constructor(d: ControllerDeps) {
    this.#d = d;
    this.doc = d.doc;
    this.readonly = d.readonly;
    this.#prepare = d.prepare ?? prepareStroke;
    this.#cache = new StrokeCache(this.#prepare);
    this.docVersion = d.doc.version;
    this.vw = d.viewport.w;
    this.vh = d.viewport.h;
    const m = d.storage.load(STORAGE.mode);
    this.mode = m === "whole" || m === "focus" ? m : "strip";
    if (this.mode !== "focus") this.#beforeFocus = this.mode;
    const t = d.settings.current.tools.active;
    if (isWriting(t)) this.lastWriting = t;
    this.cam = { zoom: Number(d.storage.load(STORAGE.pageZoom)) || 1, x: 0, y: 0 };
    this.#loadBox();
    this.input = gestureView(() => this.inputView);
    this.router = gestureRouter<Gesture>(() => (this.panHeld ? "pan" : this.tool), {
      start: (t, s) => this.#start(t, s),
      move: (t, s, p) => this.#move(t, s, p),
      end: (t) => this.#end(t),
    });
  }

  // ---------- derived ----------
  get settings(): Settings {
    return this.#d.settings.current;
  }
  get tool(): ToolKind {
    return this.settings.tools.active;
  }
  get pitch(): number {
    return this.settings.paper.pitch;
  }
  get k(): number {
    const s = this.settings.appearance.uiScale;
    return s === "auto" ? autoScale(this.vw, this.vh) : s;
  }
  get layout(): DeskLayout {
    return deskLayout({ w: this.vw, h: this.vh }, this.mode, { stripHeight: this.settings.writing.stripHeight, k: this.k });
  }
  /** The strip's layout: it also shapes the box in the other modes, so the box keeps its shape. */
  get stripRect(): Rect {
    return deskLayout({ w: this.vw, h: this.vh }, "strip", { stripHeight: this.settings.writing.stripHeight, k: this.k }).strip!;
  }
  get sheets(): number {
    void this.docVersion;
    return this.doc.sheets;
  }
  get bounds(): SheetBounds {
    return sheetBounds(this.doc.size, this.sheet);
  }
  get env(): BoxEnv {
    const r = this.stripRect;
    return { aspect: r.w / r.h, spacing: this.pitch, top: this.bounds.ruleTop, last: lastLine(this.doc.size, this.pitch) };
  }
  /** Line number in the strip ("Line 8"), counted on the current sheet. */
  get line(): number {
    return lineOf(this.box, this.pitch, this.bounds.ruleTop);
  }
  /** The page on screen: fitted to the page area in strip mode, freely zoomed otherwise. */
  get pageT(): ViewTransform {
    const area = this.layout.pageArea;
    if (this.mode === "strip") return { rect: area, origin: { x: 0, y: this.scrollY }, scale: area.w / PAGE_WIDTH };
    return camView(area, this.cam);
  }
  get stripT(): ViewTransform {
    return stripView(this.stripRect, this.box);
  }
  /** Where pen input lands. */
  get inputView(): ViewTransform {
    return this.mode === "strip" ? this.stripT : this.pageT;
  }
  /** The current sheet's rect on screen (whole page and focus write only on it). */
  get sheetRect(): Rect {
    const v = this.pageT, b = this.bounds, a = this.layout.pageArea;
    const tl = pageToScreen(v, { x: 0, y: b.top });
    const br = pageToScreen(v, { x: PAGE_WIDTH, y: Number.isFinite(b.bottom) ? b.bottom : b.top + 1e7 });
    const x = Math.max(a.x, tl.x), y = Math.max(a.y, tl.y);
    return { x, y, w: Math.max(0, Math.min(a.x + a.w, br.x) - x), h: Math.max(0, Math.min(a.y + a.h, br.y) - y) };
  }
  /** Where a stroke may start. */
  get writingArea(): Rect {
    return this.mode === "strip" ? this.stripRect : this.sheetRect;
  }
  get penWriting(): boolean {
    return this.inGesture || (this.hoverScreen !== null && inRect(this.writingArea, this.hoverScreen));
  }
  /** The hover point in page units, through the view the pen is over. */
  get hover(): Vec | null {
    const h = this.hoverScreen;
    if (!h) return null;
    return screenToPage(this.penWriting ? this.inputView : this.pageT, h);
  }

  prepared: PreparedStroke[] = $derived.by(() => {
    void this.docVersion;
    const list = this.doc.strokes.map((s) => this.#cache.get(s));
    this.#cache.prune(new Set(this.doc.strokes.map((s) => s.id)));
    return list;
  });

  /** Selected ids that still exist (after undo, erase...). */
  get liveSelection(): string[] {
    void this.docVersion;
    const present = new Set(this.doc.strokes.map((s) => s.id));
    return this.selection.filter((id) => present.has(id));
  }
  get selectionRest(): BBox | null {
    return selectionBounds(this.prepared, this.liveSelection);
  }
  get selectionBox(): BBox | null {
    const b = this.selectionRest, d = this.drag;
    if (!b || !d) return b;
    return { minX: b.minX + d.dx, minY: b.minY + d.dy, maxX: b.maxX + d.dx, maxY: b.maxY + d.dy };
  }
  get fade(): Set<string> {
    return this.drag ? new Set(this.liveSelection) : this.erasing;
  }
  get eraserRadius(): number {
    return mmToUnits(this.settings.tools.eraserMm) / 2;
  }
  /** The pen a writing tool writes with now. */
  penFor(kind: WritingKind): PenPreset {
    return effectivePen(kind, this.settings.tools, this.#d.pens);
  }
  /** Where "Apply" sits: above the selection's top-right corner, on screen; null when hidden. */
  get applyAt(): Vec | null {
    const b = this.selectionRest;
    if (this.tool !== "lasso" || !b || this.drag || this.readonly) return null;
    const v = this.mode === "strip" ? this.stripT : this.pageT;
    const area = this.mode === "strip" ? this.stripRect : this.layout.pageArea;
    const p = pageToScreen(v, { x: b.maxX, y: b.minY });
    return { x: Math.min(Math.max(p.x, area.x + 160), area.x + area.w - 8), y: Math.min(Math.max(p.y - 8, area.y + 44), area.y + area.h - 8) };
  }
  get canUndo(): boolean {
    void this.docVersion;
    return !this.readonly && this.doc.canUndo();
  }
  get canRedo(): boolean {
    void this.docVersion;
    return !this.readonly && this.doc.canRedo();
  }

  // ---------- view ----------
  resize(w: number, h: number): void {
    this.vw = w;
    this.vh = h;
    this.syncEnv();
    this.#clampView();
  }

  /** Re-sizes the box after the strip's shape or the line spacing changed, keeping its line and x. */
  syncEnv(): void {
    const e = this.env;
    const prev = this.#sizedFor;
    this.#sizedFor = e;
    if (!prev || (prev.aspect === e.aspect && prev.spacing === e.spacing)) return;
    this.#setBox(resizeBox(this.box, e, prev.spacing));
  }

  setMode(m: DeskMode): void {
    if (m === this.mode) return;
    // Finish a stroke in progress in the mode it started in.
    this.router.abort();
    if (m === "focus") {
      if (this.mode !== "focus") this.#beforeFocus = this.mode;
      this.dockOpen = true;
    }
    const from = this.mode;
    this.mode = m;
    this.#d.storage.save(STORAGE.mode, m);
    if (from === "strip" && m !== "strip") this.cam = { ...this.cam, y: Math.max(this.bounds.top, this.box.y - this.pitch * 3) };
    if (m === "strip") this.#followBox(true);
    this.#clampView();
  }

  setZoomLines(lines: number): void {
    this.#setBox(setLines(this.box, lines, this.env));
  }

  /** Strip magnification shown as "3.2×": strip height over the box height at page scale. */
  get stripZoom(): number {
    return this.stripT.scale / (this.layout.pageArea.w / PAGE_WIDTH);
  }

  /** Shows sheet `i` (0-based). Going past the last sheet adds one when the last has ink. */
  goToSheet(i: number): boolean {
    const n = this.sheets;
    if (i < 0) return false;
    if (i >= n) {
      if (this.readonly || i > n || !this.#sheetHasInk(n - 1)) return false;
      this.doc.ensureSheets(n + 1);
      this.#changed();
    }
    this.sheet = i;
    const b = this.bounds;
    this.#setBox(onLine(this.box, 1, 0, this.env));
    this.scrollY = b.top;
    this.cam = { ...this.cam, y: b.top };
    this.#clampView();
    return true;
  }

  /** Page map: scrolls the current sheet so `y` (note units) is at the top of the view. */
  scrollTo(y: number): void {
    if (this.mode === "strip") this.scrollY = y;
    else this.cam = { ...this.cam, y };
    this.#clampView();
  }

  /** The part of the sheet in view, in note units (for the page map). */
  get visibleSheet(): { top: number; bottom: number } {
    const v = this.pageT;
    const top = v.origin.y;
    return { top, bottom: top + v.rect.h / v.scale };
  }

  #sheetHasInk(i: number): boolean {
    return this.doc.strokes.some((s) => s.raw.length > 0 && sheetOf(this.doc.size, s.raw[0]!.y) === i);
  }

  #loadBox(): void {
    const e = this.env;
    let b = createBox(e, this.settings.writing.stripLines);
    try {
      const saved = JSON.parse(this.#d.storage.load(STORAGE.box(this.doc.id)) ?? "null");
      if (saved && num(saved.x) && num(saved.y) && num(saved.lines)) {
        const sheet = Math.min(this.sheets - 1, sheetOf(this.doc.size, saved.y + BASELINE * saved.h));
        this.sheet = Math.max(0, sheet);
        b = moveBox({ ...createBox(this.env, saved.lines), x: saved.x, y: saved.y }, 0, 0, this.env);
      }
    } catch {
      // a fresh box
    }
    this.#sizedFor = this.env;
    this.box = b;
    this.scrollY = this.bounds.top;
    this.cam = { ...this.cam, y: this.bounds.top };
    this.#followBox(true);
  }

  #setBox(b: ZoomBox): void {
    this.box = b;
    this.#d.storage.save(STORAGE.box(this.doc.id), JSON.stringify({ x: b.x, y: b.y, h: b.h, lines: b.lines }));
    this.#followBox(false);
  }

  /** Strip mode: the page scrolls only when the box's frame would leave the page area. */
  #followBox(force: boolean): void {
    if (this.mode !== "strip") return;
    const area = this.layout.pageArea;
    const scale = area.w / PAGE_WIDTH;
    const visible = area.h / scale;
    const b = this.box;
    if (force || b.y < this.scrollY || b.y + b.h > this.scrollY + visible) this.scrollY = b.y - visible / 3;
    this.#clampView();
  }

  /** Keeps the view on the current sheet. */
  #clampView(): void {
    const b = this.bounds;
    const area = this.layout.pageArea;
    if (this.mode === "strip") {
      const visible = area.h / (area.w / PAGE_WIDTH);
      const max = Number.isFinite(b.bottom) ? Math.max(b.top, b.bottom - visible) : Infinity;
      this.scrollY = Math.min(max, Math.max(b.top, this.scrollY));
      return;
    }
    const zoom = Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, this.cam.zoom));
    const scale = (area.w / PAGE_WIDTH) * zoom;
    const visW = area.w / scale, visH = area.h / scale;
    const x = visW >= PAGE_WIDTH ? -(visW - PAGE_WIDTH) / 2 : Math.min(Math.max(0, this.cam.x), PAGE_WIDTH - visW);
    const maxY = Number.isFinite(b.bottom) ? Math.max(b.top, b.bottom - visH) : Infinity;
    const y = Math.min(maxY, Math.max(b.top, this.cam.y));
    if (x !== this.cam.x || y !== this.cam.y || zoom !== this.cam.zoom) this.cam = { zoom, x, y };
    this.#d.storage.save(STORAGE.pageZoom, String(zoom));
  }

  #setCam(c: PageCam): void {
    this.cam = c;
    this.#clampView();
  }

  // ---------- tools ----------
  #updateTools(fn: (t: ToolSettings) => ToolSettings): void {
    this.#d.settings.update((s) => {
      s.tools = fn($state.snapshot(s.tools) as ToolSettings);
    });
  }

  setTool(t: ToolKind): void {
    // Finish a gesture in progress with the tool it started with before switching.
    this.router.abort();
    this.lassoPath = [];
    this.erasing = new Set();
    this.drag = null;
    if (t !== "lasso") {
      this.selection = [];
      this.applyKind = null;
    }
    if (isWriting(t)) this.lastWriting = t;
    if (t !== this.tool) this.#updateTools((x) => ({ ...x, active: t }));
  }

  /** Picks a tool from the case or a key. With strokes selected, a pen only chooses what Apply uses. */
  pick(t: ToolKind): void {
    if (this.tool === "lasso" && this.liveSelection.length && isWriting(t)) {
      this.applyKind = t;
      this.lastWriting = t;
      return;
    }
    this.setTool(t);
  }

  /** Redraws the selected strokes with a pen (undoable). */
  applyPen(): boolean {
    if (this.readonly || !this.liveSelection.length) return false;
    this.doc.restyle(this.liveSelection, this.penFor(this.applyKind ?? this.lastWriting));
    this.#changed();
    return true;
  }

  #changed(): void {
    this.docVersion = this.doc.version;
    this.#d.changed();
  }

  #insideSelection(p: Vec): boolean {
    const b = this.selectionRest;
    if (!b) return false;
    const pad = 6 / this.inputView.scale;
    return p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
  }

  // ---------- gestures ----------
  /** Screen point → page units, through the view frozen at pen-down. */
  toPage(cx: number, cy: number): Vec {
    return screenToPage(this.input.view(), { x: cx, y: cy });
  }

  /** May a pen-down at this screen point start a gesture? */
  accept(cx: number, cy: number): boolean {
    return (!this.readonly || this.panHeld) && inRect(this.writingArea, { x: cx, y: cy });
  }

  #start(t: Gesture, s: RawSample): void {
    this.input.freeze();
    this.inGesture = true;
    if (t === "pan") {
      const v = this.input.view();
      this.pan = { screen: pageToScreen(v, s), scale: v.scale, box: this.box, cam: this.cam, scrollY: this.scrollY };
    } else if (isWriting(t)) {
      this.#current = { raw: [s], pen: this.penFor(t), seed: this.doc.strokes.length + 1 };
      this.live = this.#prepare(this.#current, false);
    } else if (t === "eraser") {
      this.#eraserPath = [s];
      this.erasing = new Set(eraserHits(this.prepared, this.#eraserPath, this.eraserRadius));
    } else if (this.liveSelection.length && this.#insideSelection(s)) {
      this.drag = { start: s, dx: 0, dy: 0 };
    } else {
      this.selection = [];
      this.applyKind = null;
      this.lassoPath = [s];
    }
  }

  #move(t: Gesture, samples: RawSample[], predicted: RawSample[]): void {
    const last = samples[samples.length - 1];
    if (!last) return;
    if (t === "pan") {
      const p = this.pan;
      if (!p) return;
      const sp = pageToScreen(this.input.view(), last);
      const dx = (sp.x - p.screen.x) / p.scale;
      const dy = (sp.y - p.screen.y) / p.scale;
      if (this.mode === "strip") this.#setBox(moveBox(p.box, -dx, -dy, this.env));
      else this.#setCam({ ...p.cam, x: p.cam.x - dx, y: p.cam.y - dy });
    } else if (isWriting(t)) {
      const c = this.#current;
      if (!c) return;
      c.raw.push(...samples);
      this.live = this.#prepare({ ...c, raw: predicted.length ? c.raw.concat(predicted) : c.raw }, false);
    } else if (t === "eraser") {
      if (!this.#eraserPath.length) return;
      // Only the new part of the path needs testing.
      const segment = [this.#eraserPath[this.#eraserPath.length - 1]!, ...samples];
      this.#eraserPath.push(...samples);
      const hits = eraserHits(this.prepared, segment, this.eraserRadius).filter((id) => !this.erasing.has(id));
      if (hits.length) this.erasing = new Set([...this.erasing, ...hits]);
    } else if (this.drag) {
      this.drag = { ...this.drag, dx: last.x - this.drag.start.x, dy: last.y - this.drag.start.y };
    } else if (this.lassoPath.length) {
      this.lassoPath = [...this.lassoPath, ...samples];
    }
  }

  #end(t: Gesture): void {
    this.input.release();
    this.inGesture = false;
    if (t === "pan") {
      this.pan = null;
      return;
    }
    if (isWriting(t)) return this.#commit();
    if (t === "eraser") {
      if (this.erasing.size) {
        this.doc.remove([...this.erasing]);
        this.#changed();
      }
      this.#eraserPath = [];
      this.erasing = new Set();
    } else if (this.drag) {
      this.doc.move(this.liveSelection, this.drag.dx, this.drag.dy);
      this.drag = null;
      this.#changed();
    } else if (this.lassoPath.length) {
      this.selection = lassoSelect(this.prepared, this.lassoPath);
      this.lassoPath = [];
    }
  }

  #commit(): void {
    const c = this.#current;
    this.#current = null;
    this.live = null;
    if (!c) return;
    this.doc.add({ id: crypto.randomUUID(), raw: c.raw, pen: c.pen, seed: c.seed });
    this.#changed();
    if (this.mode !== "strip") return;
    const w = this.settings.writing;
    if (shouldAdvance(this.box, c.raw[c.raw.length - 1]!, { zone: w.advanceZone, onLift: w.advanceOnLift })) this.#advance();
  }

  /** Along the line; at its end a new line; past the sheet's last line, the next sheet. */
  #advance(): void {
    if (atLineEnd(this.box) && atLastLine(this.box, this.env)) {
      this.goToSheet(this.sheet + 1);
      return;
    }
    this.#setBox(advance(this.box, this.settings.writing.advanceStep, this.env));
  }

  #newLine(): void {
    if (atLastLine(this.box, this.env)) this.goToSheet(this.sheet + 1);
    else this.#setBox(newLine(this.box, this.env));
  }

  /** A pen tap on the page (strip mode) moves the box there. */
  tapPage(screen: Vec): void {
    if (this.mode !== "strip" || !inRect(this.sheetRect, screen)) return;
    this.#setBox(boxAtTap(this.box, screenToPage(this.pageT, screen), this.env));
  }

  // ---------- keys and wheel ----------
  /** Runs a key action. False when it did nothing (so the key may do its usual thing). */
  run(a: ActionId | "escape"): boolean {
    switch (a) {
      case "undo":
        if (!this.readonly && this.doc.undo()) this.#afterHistory();
        return true;
      case "redo":
        if (!this.readonly && this.doc.redo()) this.#afterHistory();
        return true;
      case "library":
      case "settings":
      case "penLab":
        this.router.abort();
        this.#d.open(a);
        return true;
      case "toggleMode":
        this.setMode(this.mode === "strip" ? "whole" : "strip");
        return true;
      case "focus":
        this.setMode(this.mode === "focus" ? this.#beforeFocus : "focus");
        return true;
      case "prevSheet":
        return this.goToSheet(this.sheet - 1);
      case "nextSheet":
        return this.goToSheet(this.sheet + 1);
      case "showTools":
        if (this.mode !== "focus") return false;
        this.dockOpen = !this.dockOpen;
        return true;
      case "slot1":
      case "slot2":
      case "slot3":
      case "slot4":
      case "slot5":
      case "slot6":
      case "slot7": {
        const k = slotKind(Number(a.slice(4)));
        if (k) this.pick(k);
        return true;
      }
      case "eraser":
        this.setTool(this.tool === "eraser" ? this.lastWriting : "eraser");
        return true;
      case "lasso":
        this.setTool(this.tool === "lasso" ? this.lastWriting : "lasso");
        return true;
      case "applyPen":
        return this.applyPen();
      case "deleteSelection":
        if (this.readonly || !this.liveSelection.length) return false;
        this.doc.remove(this.liveSelection);
        this.selection = [];
        this.#changed();
        return true;
      case "escape":
        if (this.liveSelection.length) {
          this.selection = [];
          this.applyKind = null;
        } else if (this.mode === "focus") this.setMode(this.#beforeFocus);
        else if (!isWriting(this.tool)) this.setTool(this.lastWriting);
        else return false;
        return true;
      case "advance":
        if (this.mode === "strip") this.#advance();
        else this.#setCam({ ...this.cam, y: this.cam.y + (0.5 * this.layout.pageArea.h) / this.pageT.scale });
        return true;
      case "newLine":
        if (this.mode === "strip") this.#newLine();
        return this.mode === "strip";
      case "zoomIn":
      case "zoomOut":
        if (this.mode === "strip") this.setZoomLines(this.box.lines + (a === "zoomIn" ? -0.2 : 0.2));
        else {
          const area = this.layout.pageArea;
          this.#setCam(zoomAt(area, this.cam, a === "zoomIn" ? 1.25 : 0.8, { x: area.x + area.w / 2, y: area.y + area.h / 2 }));
        }
        return true;
      case "moveLeft":
      case "moveRight":
      case "moveUp":
      case "moveDown": {
        const dx = a === "moveLeft" ? -0.3 : a === "moveRight" ? 0.3 : 0;
        const dy = a === "moveUp" ? -1 : a === "moveDown" ? 1 : 0;
        if (this.mode === "strip") this.#setBox(moveBox(this.box, dx * this.box.w, dy * this.pitch, this.env));
        else this.#setCam(panBy(this.layout.pageArea, this.cam, dx * this.layout.pageArea.w, dy * this.pitch * 2 * this.pageT.scale));
        return true;
      }
      default:
        return false;
    }
  }

  /** After undo/redo: follow the ink to the sheet it changed. */
  #afterHistory(): void {
    this.#changed();
    if (this.sheet >= this.sheets) this.goToSheet(this.sheets - 1);
  }

  wheel(e: { ctrlKey: boolean; shiftKey: boolean; deltaX: number; deltaY: number; deltaMode: number; clientX: number; clientY: number }): void {
    const factor = e.ctrlKey ? wheelZoomFactor(e.deltaY, e.deltaMode) : 1;
    if (this.mode !== "strip") {
      const area = this.layout.pageArea;
      if (e.ctrlKey) this.#setCam(zoomAt(area, this.cam, factor, { x: e.clientX, y: e.clientY }));
      else {
        const px = e.deltaMode === 0 ? 1 : 40;
        // Shift turns a mouse wheel sideways; a touchpad sends deltaX itself.
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        this.#setCam(panBy(area, this.cam, dx * px, dy * px));
      }
    } else if (e.ctrlKey) this.setZoomLines(this.box.lines / factor);
    else if (inRect(this.layout.pageArea, { x: e.clientX, y: e.clientY })) {
      // Over the page: scroll the sheet; over the strip: move the box a line.
      this.scrollY += (e.deltaMode === 0 ? e.deltaY : e.deltaY * 40) / this.pageT.scale;
      this.#clampView();
    } else this.#setBox(moveBox(this.box, 0, Math.sign(e.deltaY) * this.pitch, this.env));
  }
}
