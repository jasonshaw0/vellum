// Everything the writing screen does, without the DOM: the strip and Focus, the zoom box and sheets,
// tools, pen gestures, keys and the wheel. The screen component wires pointer events and
// canvases to it; tests drive it directly.
import { clipboard, clipBox, pasteStrokes } from "../../doc/clipboard";
import { imageAt, imageStroke } from "../../doc/image";
import { assetName } from "../../notes/paths";
import { assets } from "../../render/assets";
import { eraseStroke } from "../../doc/erase";
import {
  constrain,
  hitShape,
  inkPoints,
  measure,
  MIN_SHAPE,
  moveHandle,
  shapeHandles,
  shapePenMm,
  shapeStroke,
  snapToPoint,
  translateShape,
  type Shape,
  type ShapeFill,
  type ShapeKind,
} from "../../doc/shapes";
import { MIN_AXES, newAxes, onAxesLines, type Axes } from "../../doc/axes";
import { eraserHits, lassoSelect, selectionBounds } from "../../doc/hit";
import { applyPoint, IDENTITY, transformStrokes, type Transform } from "../../doc/transform";
import type { PageDoc } from "../../doc/pageDoc";
import type { Stroke } from "../../doc/types";
import { lastLine, sheetBounds, sheetOf, type SheetBounds } from "../../doc/sheets";
import { applySpace, guideAt, lowestY, planSpace, shiftTop, snapLines, spaceGrid, spaceMoves, type SpaceGrid, type SpacePlan } from "../../doc/space";
import { mmToUnits, PAGE_WIDTH, unitsToMm } from "../../engine/constants";
import type { BBox, RawSample, Vec } from "../../engine/types";
import type { ActionId } from "../../keys/actions";
import type { PresetStore } from "../../pens/store";
import type { PenPreset } from "../../pens/types";
import { prepareStroke, StrokeCache, type PreparedStroke } from "../../render/prepared";
import type { InkRef } from "../../ink/inks";
import type { PenItem, Settings, ShapeItem, ToolItem, ToolKind, ToolSettings } from "../../settings/types";
import {
  activeItem,
  effectivePen,
  firstOfKind,
  isEraser,
  isLasso,
  isPen,
  isShape,
  isWriting,
  itemById,
  nthItem,
  setItemWidth,
  stepItemWidth,
  updateItem,
} from "../../tools/slots";
import { gestureRouter, gestureView, type GestureRouter } from "../../view/gesture";
import { autoScale, deskLayout, inRect, type DeskLayout } from "../../view/layout";
import { pageToScreen, screenToPage, type Rect, type ViewTransform } from "../../view/mapper";
import { camView, panBy, wheelZoomFactor, zoomAt, MAX_PAGE_ZOOM, MIN_PAGE_ZOOM, type PageCam } from "../../view/pageZoom";
import { stripView } from "../../view/strip";
import {
  advance,
  atLastLine,
  atLineEnd,
  BASELINE,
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

/** What a pen gesture does: the tool in hand, panning (pan key held), dragging the strip's frame, or a space drag. */
export type Gesture = ToolKind | "pan" | "box" | "space";
/** Where a gesture started: the strip, the page, or the handle of the strip's frame on the page. */
type Target = "strip" | "page" | "box";

export interface ControllerDeps {
  doc: PageDoc;
  readonly: boolean;
  settings: { readonly current: Settings; update(fn: (s: Settings) => void): void };
  pens: PresetStore;
  storage: { load(key: string): string | null; save(key: string, value: string): void };
  /** The note changed: schedule a save. */
  changed(): void;
  /** Opens app-level things (the controller never shows them itself). */
  open(what: "settings" | "penLab" | "calculator"): void;
  /** Builds a drawable stroke; tests pass one that needs no canvas. */
  prepare?: (s: { raw: RawSample[]; pen: PenPreset; seed: number; id?: string; hand?: number }, final: boolean) => PreparedStroke;
  viewport: { w: number; h: number };
  /**
   * Embedded in a panel (the calculator): no strip, Focus or sidebar, and the page fills
   * `frame` (set by the panel, in window coordinates) instead of the desk layout.
   */
  embedded?: boolean;
  /** The note's files (images): read one, save one. Without them pictures can't be pasted. */
  loadAsset?: (name: string) => Promise<Uint8Array | null>;
  saveAsset?: (name: string, data: Uint8Array) => Promise<void>;
}

/** A space drag under way: the guide, the lines it inserts (negative: removes), where the guide goes. */
export interface SpaceDrag {
  guide: number;
  lines: number;
  /** Where the content that started at the guide is now (page units). */
  target: number;
  /** Removing has gone as far as it can (the content above is in the way). */
  stopped: boolean;
  /** How far each stroke below moves. */
  moves: { id: string; dy: number }[];
}

/** The selection's frame: corners TL, TR, BR, BL (page units), the turn handle on its stem, the centre. */
export interface SelectionFrame {
  corners: Vec[];
  rotateHandle: Vec;
  centre: Vec;
}
/** Screen pixels: the turn handle's stem; how near a handle the pen must land; what counts as a tap. */
const STEM_PX = 28;

/** Where the turn handle sits for a view of this scale (screen px per page unit): a fixed stem on screen. */
export function rotateHandleAt(f: { corners: Vec[]; centre: Vec }, scale: number): Vec {
  const top = { x: (f.corners[0]!.x + f.corners[1]!.x) / 2, y: (f.corners[0]!.y + f.corners[1]!.y) / 2 };
  let ux = top.x - f.centre.x, uy = top.y - f.centre.y;
  const len = Math.hypot(ux, uy);
  [ux, uy] = len > 1e-9 ? [ux / len, uy / len] : [0, -1];
  const stem = STEM_PX / scale;
  return { x: top.x + ux * stem, y: top.y + uy * stem };
}
/** A paste or duplicate in the same note lands this far (page units) down and right. */
const PASTE_OFFSET = 24;
/** A pasted picture is at most this share of the page's width. */
const IMAGE_MAX_SHARE = 0.6;
const HANDLE_PX = 12;
const TAP_PX = 3;
const ROTATE_SNAP_DEG = 15;
const ROTATE_SNAP_TOL_DEG = 4;

export const STORAGE = {
  strip: "vellum.view.strip",
  sidebar: "vellum.view.sidebar",
  focus: "vellum.view.focus",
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
  /** The writing strip is out: the pen writes in it, magnified; the page follows the box. Off by default. */
  strip = $state(false);
  /** Focus: the page alone, with a floating toolbar. */
  focus = $state(false);
  /** The notebooks sidebar is open (not shown in Focus). */
  sidebar = $state(false);
  /** Embedded: where the panel's writing area is on screen. */
  frame: Rect | null = $state.raw(null);
  vw = $state(1440);
  vh = $state(900);
  docVersion = $state(0);
  /** The sheet in view (0-based). */
  sheet = $state(0);
  box: ZoomBox = $state.raw({ x: 0, y: 0, w: 1, h: 1, lines: 1.6 });
  /** The page view: zoom (1 = the sheet fits the page area's width) and the page point at its top-left. */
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
  /** Pixel eraser at work: the strokes as they look with the cuts made so far (committed on lift). */
  eraseView: readonly Stroke[] | null = $state.raw(null);
  /** Per original stroke id, the pieces it is cut into so far; and each piece's original. */
  #cuts = new Map<string, Stroke[]>();
  #pieceOf = new Map<string, string>();
  #lassoStart: Vec | null = null;

  // ---------- shapes ----------
  /** Shift is held (square boxes, round ellipses, lines at 45°). */
  shiftHeld = $state(false);
  /** The shape picked with the shape tool (its handles show). */
  shapeSel: string | null = $state(null);
  /** A shape being reshaped or moved, shown in place of the stroke until the pen lifts. */
  shapeDraft: Stroke | null = $state.raw(null);
  /** The readout beside the pen while drawing or reshaping: "31 mm · snapped 60°". */
  shapeHint: { at: Vec; text: string; snapped: string | null } | null = $state.raw(null);
  #shapeOp:
    | { kind: "draw"; a: Vec; last: Vec; draft: Stroke | null }
    | { kind: "handle"; before: Stroke & { shape: Shape }; index: number }
    | { kind: "move"; before: Stroke & { shape: Shape }; start: Vec }
    | null = null;
  /** Ends and corners of other ink, gathered at pen-down, for snapping. */
  #snapPts: Vec[] = [];
  /** The selection being moved, scaled or turned: shown through this until the pen lifts. */
  drag: Transform | null = $state.raw(null);
  #selOp: { kind: "move" | "scale" | "rotate"; start: Vec; frame: SelectionFrame; corner: number; travel: number; downScreen: Vec } | null = null;
  /** Axes whose panel was opened from the selection's menu (the lasso); the shape tool's pick opens its own. */
  axesMenuId: string | null = $state(null);
  /** A tap on the selection opened its menu here (screen pixels); null when closed. */
  selectionMenuAt: Vec | null = $state.raw(null);
  panHeld = $state(false);
  pan: { screen: Vec; scale: number; box: ZoomBox; cam: PageCam } | null = $state.raw(null);
  /** Dragging the strip's frame by its handle on the page. */
  boxDrag: { start: Vec; box: ZoomBox } | null = $state.raw(null);
  /** The id of the pen last in hand (eraser and lasso toggles return to it). */
  lastPen = $state("fountain");
  /** With a selection, picking a pen (by id) chooses what Apply uses instead of switching tools. */
  applyId: string | null = $state(null);
  /** "Insert or remove space" is armed: the next pen gesture is a space drag (the tool in hand stays). */
  spaceArmed = $state(false);
  /** The space drag under way (shown live, committed on lift). */
  space: SpaceDrag | null = $state.raw(null);
  #spaceOp: { grid: SpaceGrid; plan: SpacePlan; y0: number } | null = null;

  #current: { raw: RawSample[]; pen: PenPreset; seed: number; hand: number } | null = null;
  /** Set by accept() at pen-down: which view the gesture maps through. */
  #target: Target = "page";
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
    this.strip = !d.embedded && d.storage.load(STORAGE.strip) === "1";
    this.focus = !d.embedded && d.storage.load(STORAGE.focus) === "1";
    this.sidebar = !d.embedded && d.storage.load(STORAGE.sidebar) === "1";
    const tools = d.settings.current.tools;
    const pen = isPen(activeItem(tools)) ? activeItem(tools) : tools.items.find(isPen);
    if (pen) this.lastPen = pen.id;
    this.cam = { zoom: Number(d.storage.load(STORAGE.pageZoom)) || 1, x: 0, y: 0 };
    this.#loadBox();
    this.input = gestureView(() => this.inputView);
    this.router = gestureRouter<Gesture>(() => (this.panHeld ? "pan" : this.#target === "box" ? "box" : this.spaceArmed ? "space" : this.tool), {
      start: (t, s) => this.#start(t, s),
      move: (t, s, p) => this.#move(t, s, p),
      end: (t) => this.#end(t),
    });
  }

  // ---------- derived ----------
  get settings(): Settings {
    return this.#d.settings.current;
  }
  /** The tool in hand. */
  get item(): ToolItem {
    return activeItem(this.settings.tools);
  }
  get activeId(): string {
    return this.item.id;
  }
  /** Its kind (what a gesture does). */
  get tool(): ToolKind {
    return this.item.kind;
  }
  /** With a selection: the pen Apply would use, if one was picked. */
  get applyItem(): PenItem | null {
    const t = this.applyId ? itemById(this.settings.tools, this.applyId) : undefined;
    return t && isPen(t) ? t : null;
  }
  get pitch(): number {
    return this.settings.paper.pitch;
  }
  get k(): number {
    const s = this.settings.appearance.uiScale;
    return s === "auto" ? autoScale(this.vw, this.vh) : s;
  }
  get layout(): DeskLayout {
    if (this.#d.embedded) {
      const f = this.frame ?? { x: 0, y: 0, w: 1, h: 1 };
      return { k: 1, topBar: { x: 0, y: 0, w: 0, h: 0 }, rail: null, nav: null, strip: null, sidebar: null, pageArea: f };
    }
    return deskLayout({ w: this.vw, h: this.vh }, { strip: this.strip, focus: this.focus, sidebar: this.sidebar }, { stripHeight: this.settings.writing.stripHeight, k: this.k });
  }
  /** The strip's layout: it also shapes the box in the other modes, so the box keeps its shape. */
  get stripRect(): Rect {
    return deskLayout({ w: this.vw, h: this.vh }, { strip: true, focus: this.focus, sidebar: this.sidebar }, { stripHeight: this.settings.writing.stripHeight, k: this.k }).strip!;
  }
  get sheets(): number {
    void this.docVersion;
    return this.doc.sheets;
  }
  get bounds(): SheetBounds {
    return sheetBounds(this.doc.layout, this.sheet);
  }
  get env(): BoxEnv {
    const r = this.stripRect;
    return { aspect: r.w / r.h, spacing: this.pitch, top: this.bounds.ruleTop, last: lastLine(this.doc.layout, this.pitch, this.sheet) };
  }
  /** Line number in the strip ("Line 8"), counted on the current sheet. */
  get line(): number {
    return lineOf(this.box, this.pitch, this.bounds.ruleTop);
  }
  /** The page on screen, zoomed and panned freely; with the strip out it follows the strip's frame. */
  get pageT(): ViewTransform {
    return camView(this.layout.pageArea, this.cam);
  }
  get stripT(): ViewTransform {
    return stripView(this.stripRect, this.box);
  }
  /** Where pen input lands: the strip when the gesture started in it, otherwise the page. */
  get inputView(): ViewTransform {
    return this.strip && this.#target === "strip" ? this.stripT : this.pageT;
  }
  /** The handle on the strip's frame (bottom-right of the frame on the page), in screen pixels. */
  get boxHandle(): Rect | null {
    if (!this.strip) return null;
    const p = pageToScreen(this.pageT, { x: this.box.x + this.box.w, y: this.box.y + this.box.h });
    const r = { x: p.x - 52, y: p.y - 12, w: 56, h: 24 };
    return inRect(this.layout.pageArea, { x: r.x + r.w / 2, y: r.y + r.h / 2 }) ? r : null;
  }
  /** The current sheet's rect on screen (whole page and focus write only on it). */
  get sheetRect(): Rect {
    const v = this.pageT, b = this.bounds, a = this.layout.pageArea;
    const tl = pageToScreen(v, { x: 0, y: b.top });
    const br = pageToScreen(v, { x: PAGE_WIDTH, y: Number.isFinite(b.bottom) ? b.bottom : b.top + 1e7 });
    const x = Math.max(a.x, tl.x), y = Math.max(a.y, tl.y);
    return { x, y, w: Math.max(0, Math.min(a.x + a.w, br.x) - x), h: Math.max(0, Math.min(a.y + a.h, br.y) - y) };
  }
  /** Where a stroke may start: the sheet, and the strip when it is out. */
  #writable(p: Vec): Target | null {
    if (this.strip && inRect(this.stripRect, p)) return "strip";
    if (this.boxHandle && inRect(this.boxHandle, p)) return "box";
    return inRect(this.sheetRect, p) ? "page" : null;
  }
  get penWriting(): boolean {
    return this.inGesture || (this.hoverScreen !== null && this.#writable(this.hoverScreen) !== null);
  }
  /** The pen is over the strip frame's handle (the screen shows a grab cursor). */
  get overHandle(): boolean {
    return !this.inGesture && this.hoverScreen !== null && this.#writable(this.hoverScreen) === "box";
  }
  /** Which view the pen is over (or writing in): the strip or the page. */
  get hoverOn(): "page" | "strip" | null {
    if (this.inGesture) return this.strip && this.#target === "strip" ? "strip" : "page";
    const h = this.hoverScreen;
    if (!h) return null;
    return this.strip && inRect(this.stripRect, h) ? "strip" : "page";
  }
  /** The hover point in page units, through the view the pen is over. */
  get hover(): Vec | null {
    const h = this.hoverScreen;
    if (!h) return null;
    if (this.inGesture) return screenToPage(this.inputView, h);
    return screenToPage(this.strip && inRect(this.stripRect, h) ? this.stripT : this.pageT, h);
  }

  prepared: PreparedStroke[] = $derived.by(() => {
    void this.docVersion;
    const draft = this.shapeDraft;
    const base = this.eraseView ?? this.doc.strokes;
    const strokes = draft ? base.map((s) => (s.id === draft.id ? draft : s)) : base;
    const list = strokes.map((s) => this.#cache.get(s));
    this.#cache.prune(new Set(strokes.map((s) => s.id)));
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
  /** The box around the selection (axis-aligned bounds of its frame), page units. */
  get selectionBox(): BBox | null {
    const f = this.selectionFrame;
    if (!f) return null;
    const xs = f.corners.map((p) => p.x), ys = f.corners.map((p) => p.y);
    return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  }
  /** The selection's frame with the lasso in hand: corners (TL, TR, BR, BL), the turn handle, the centre. */
  get selectionFrame(): SelectionFrame | null {
    const b = this.selectionRest;
    if (this.tool !== "lasso" || !b) return null;
    const t = this.drag ?? IDENTITY;
    const corners = [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }].map((p) => applyPoint(t, p));
    const centre = applyPoint(t, { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 });
    // The handle as the pen's view shows it (each view draws its own: overlays.paintSelection).
    return { corners, centre, rotateHandle: rotateHandleAt({ corners, centre }, this.inputView.scale) };
  }
  get fade(): Set<string> {
    if (this.space) return new Set(this.space.moves.map((m) => m.id));
    return this.drag ? new Set(this.liveSelection) : this.erasing;
  }
  /** The eraser in hand (or the case's first eraser, for the cursor ring). */
  get eraser() {
    const t = this.item;
    return isEraser(t) ? t : (this.settings.tools.items.find(isEraser) ?? null);
  }
  get eraserRadius(): number {
    return mmToUnits(this.eraser?.mm ?? 3) / 2;
  }
  /** The pen a tool (by id) writes with now; the case's first pen if that is not a pen. */
  penFor(id: string): PenPreset {
    const t = itemById(this.settings.tools, id);
    const pen = t && isPen(t) ? t : this.settings.tools.items.find(isPen);
    return effectivePen(pen ?? { id: "", kind: "fountain", preset: "builtin:fountain", ink: "carbon", mm: 0.6 }, this.#d.pens);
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
  /** Embedded: the panel's writing area moved or changed size (window coordinates). */
  setFrame(r: Rect): void {
    const f = this.frame;
    if (f && f.x === r.x && f.y === r.y && f.w === r.w && f.h === r.h) return;
    this.frame = r;
    this.#clampView();
  }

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

  /** Brings the writing strip out or puts it away. */
  setStrip(on: boolean): void {
    if (on === this.strip || this.#d.embedded) return;
    // Finish a stroke in progress where it started.
    this.router.abort();
    this.strip = on;
    this.#d.storage.save(STORAGE.strip, on ? "1" : "0");
    if (on) this.#followBox(true);
    else this.cam = { ...this.cam, y: Math.max(this.bounds.top, this.box.y - this.pitch * 3) };
    this.#clampView();
  }

  setSidebar(on: boolean): void {
    if (on === this.sidebar || this.#d.embedded) return;
    this.router.abort();
    this.sidebar = on;
    this.#d.storage.save(STORAGE.sidebar, on ? "1" : "0");
    if (this.strip) this.#followBox(true);
    this.#clampView();
  }

  setFocus(on: boolean): void {
    if (on === this.focus || this.#d.embedded) return;
    this.router.abort();
    this.focus = on;
    if (on) this.dockOpen = true;
    this.#d.storage.save(STORAGE.focus, on ? "1" : "0");
    if (this.strip) this.#followBox(true);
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
    this.cam = { ...this.cam, y: b.top };
    this.#setBox(onLine(this.box, 1, 0, this.env));
    this.#clampView();
    return true;
  }

  /** Page map: scrolls the current sheet so `y` (note units) is at the top of the view. */
  scrollTo(y: number): void {
    this.cam = { ...this.cam, y };
    this.#clampView();
  }

  /** The part of the sheet in view, in note units (for the page map). */
  get visibleSheet(): { top: number; bottom: number } {
    const v = this.pageT;
    const top = v.origin.y;
    return { top, bottom: top + v.rect.h / v.scale };
  }

  #sheetHasInk(i: number): boolean {
    return this.doc.strokes.some((s) => s.raw.length > 0 && sheetOf(this.doc.layout, s.raw[0]!.y) === i);
  }

  #loadBox(): void {
    const e = this.env;
    let b = createBox(e, this.settings.writing.stripLines);
    try {
      const saved = JSON.parse(this.#d.storage.load(STORAGE.box(this.doc.id)) ?? "null");
      if (saved && num(saved.x) && num(saved.y) && num(saved.lines)) {
        const sheet = Math.min(this.sheets - 1, sheetOf(this.doc.layout, saved.y + BASELINE * saved.h));
        this.sheet = Math.max(0, sheet);
        b = moveBox({ ...createBox(this.env, saved.lines), x: saved.x, y: saved.y }, 0, 0, this.env);
      }
    } catch {
      // a fresh box
    }
    this.#sizedFor = this.env;
    this.box = b;
    this.cam = { ...this.cam, y: this.bounds.top };
    this.#followBox(true);
  }

  #setBox(b: ZoomBox): void {
    this.box = b;
    this.#d.storage.save(STORAGE.box(this.doc.id), JSON.stringify({ x: b.x, y: b.y, h: b.h, lines: b.lines }));
    this.#followBox(false);
  }

  /** While the frame is dragged on the page, the page stays still under the pen. */
  #setBoxQuiet(b: ZoomBox): void {
    this.box = b;
  }

  /** With the strip out, the page moves only when the strip's frame would leave the view. */
  #followBox(force: boolean): void {
    if (!this.strip) return;
    const v = camView(this.layout.pageArea, this.cam);
    const visW = v.rect.w / v.scale, visH = v.rect.h / v.scale;
    const b = this.box;
    let { x, y } = this.cam;
    if (force || b.y < y || b.y + b.h > y + visH) y = b.y - visH / 3;
    if (b.x < x || b.x + b.w > x + visW) x = b.w > visW ? b.x : Math.min(b.x, Math.max(x, b.x + b.w - visW));
    this.cam = { ...this.cam, x, y };
    this.#clampView();
  }

  /** Keeps the view on the current sheet. */
  #clampView(): void {
    const b = this.bounds;
    const area = this.layout.pageArea;
    // Embedded, the page always fills the panel's width (no empty margins beside it).
    const zoom = Math.min(MAX_PAGE_ZOOM, Math.max(this.#d.embedded ? 1 : MIN_PAGE_ZOOM, this.cam.zoom));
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

  /** Puts a tool (by id) in hand. */
  setTool(id: string): void {
    const t = itemById(this.settings.tools, id);
    if (!t) return;
    // Finish a gesture in progress with the tool it started with before switching.
    this.router.abort();
    this.lassoPath = [];
    this.erasing = new Set();
    this.drag = null;
    this.selectionMenuAt = null;
    this.spaceArmed = false;
    if (t.kind !== "lasso") {
      this.selection = [];
      this.applyId = null;
    }
    if (t.kind !== "shape") this.shapeSel = null;
    this.axesMenuId = null;
    if (isPen(t)) this.lastPen = id;
    if (id !== this.activeId) this.#updateTools((x) => ({ ...x, active: id }));
  }

  /** Picks a tool from the case or a key. With strokes selected, a pen only chooses what Apply uses. */
  pick(id: string): void {
    this.setTool(id);
  }

  /** Back to the last pen (the eraser or lasso was in hand). */
  backToPen(): void {
    const pen = itemById(this.settings.tools, this.lastPen) ?? this.settings.tools.items.find(isPen);
    if (pen) this.setTool(pen.id);
  }

  /** Toggles between the first tool of a kind and the last pen. */
  #toggle(kind: "eraser" | "lasso"): void {
    if (this.tool === kind) return this.backToPen();
    const t = firstOfKind(this.settings.tools, kind);
    if (t) this.setTool(t.id);
  }

  /** The tool whose width the stepper and size keys change: none for the lasso. */
  get widthItem(): Exclude<ToolItem, { kind: "lasso" }> | null {
    const t = this.applyItem ?? this.item;
    return t.kind === "lasso" ? null : t;
  }

  /** One width step thicker (+1) or thinner (-1) for the tool in hand. */
  stepWidth(dir: 1 | -1): boolean {
    const t = this.widthItem;
    if (!t) return false;
    this.#updateTools((x) => stepItemWidth(x, t.id, dir));
    return true;
  }

  /** The tool in hand takes its width preset `n` (1…5). */
  sizePreset(n: number): boolean {
    const t = this.widthItem;
    const mm = t ? this.settings.tools.sizes[t.kind][n - 1] : undefined;
    if (!t || mm === undefined) return false;
    this.#updateTools((x) => setItemWidth(x, t.id, mm));
    return true;
  }

  /** Changes one tool's settings (mode, back-after...). */
  editItem(id: string, fn: (t: ToolItem) => ToolItem): void {
    this.#updateTools((x) => updateItem(x, id, fn));
  }

  /** The lasso's job is done (moved, deleted, redrawn): back to the pen if it asks to. */
  #lassoDone(): void {
    const t = this.item;
    if (isLasso(t) && t.backAfter) this.backToPen();
  }

  /** Removes all the ink on the current sheet (undoable). How many strokes went. */
  clearSheet(): number {
    if (this.readonly) return 0;
    this.router.abort();
    const ids = this.doc.strokes.filter((s) => s.raw.length > 0 && sheetOf(this.doc.layout, s.raw[0]!.y) === this.sheet).map((s) => s.id);
    if (!ids.length) return 0;
    this.doc.remove(ids);
    this.selection = [];
    this.#changed();
    return ids.length;
  }

  // ---------- shapes ----------
  get #shapeTool(): ShapeItem | null {
    const t = this.item;
    return isShape(t) ? t : null;
  }
  /** 10 screen pixels, in page units, through the view the pen is using. */
  get #snapRadius(): number {
    return 10 / this.input.view().scale;
  }

  /** The shape whose handles show: the one picked with the shape tool (the lasso gives a selection frame instead). */
  get editShape(): (Stroke & { shape: Shape }) | null {
    void this.docVersion;
    const id = this.tool === "shape" ? this.shapeSel : null;
    const s = id ? this.doc.strokes.find((x) => x.id === id) : undefined;
    return s?.shape ? (s as Stroke & { shape: Shape }) : null;
  }
  /** Its handles as they are now (following a drag). */
  get handles(): Vec[] {
    const s = this.shapeDraft ?? this.editShape;
    return s?.shape && !this.drag ? shapeHandles(s.shape) : [];
  }

  /** Pen-down on the edited shape: a handle reshapes it; its line (shape tool) moves it. */
  #startShapeEdit(s: Vec, t: "shape" | "lasso"): boolean {
    const sel = this.editShape;
    if (!sel || this.readonly) return false;
    const r = this.#snapRadius * 1.4;
    const index = shapeHandles(sel.shape).findIndex((h) => Math.hypot(h.x - s.x, h.y - s.y) <= r);
    this.#snapPts = inkPoints(this.doc.strokes, sel.id);
    // Axes move by their edge or their axes: inside them the shape tool still draws (a line on a graph).
    const onIt = sel.shape.kind === "axes" ? onAxesLines(sel.shape, sel.pen.size, s, this.#snapRadius) : hitShape(sel.shape, sel.pen.size, s, this.#snapRadius);
    if (index >= 0) this.#shapeOp = { kind: "handle", before: sel, index };
    else if (t === "shape" && onIt) this.#shapeOp = { kind: "move", before: sel, start: { x: s.x, y: s.y } };
    else return false;
    return true;
  }

  #moveShape(last: Vec): void {
    const op = this.#shapeOp!;
    const snapOn = this.#shapeTool?.snap ?? true;
    if (op.kind === "move") {
      const shape = translateShape(op.before.shape, last.x - op.start.x, last.y - op.start.y);
      this.shapeDraft = shapeStroke(op.before.id, shape, op.before.pen, op.before.seed);
      this.shapeHint = null;
      return;
    }
    const kind: ShapeKind = op.kind === "draw" ? this.#shapeTool!.shape : op.before.shape.kind;
    // The fixed point the far end is measured from: where the drawing began, or the other end/corner.
    const from = op.kind === "draw" ? op.a : shapeHandles(op.before.shape)[kind === "line" || kind === "arrow" ? 1 - op.index : (op.index + 2) % 4]!;
    const onInk = snapOn ? snapToPoint(last, this.#snapPts, this.#snapRadius) : null;
    const c = onInk ? { b: onInk, snapped: null } : constrain(kind, from, last, { square: this.shiftHeld, snapAngle: snapOn });
    let shape: Shape;
    let stroke: Stroke;
    if (op.kind === "draw") {
      const t = this.#shapeTool!;
      shape = { kind, a: op.a, b: c.b, fill: t.fill, ...(kind === "axes" ? { axes: newAxes(this.settings.axes, op.a, c.b) } : {}) };
      stroke = shapeStroke(op.draft?.id ?? crypto.randomUUID(), shape, shapePenMm(t.ink, t.mm), this.doc.strokes.length + 1);
      op.draft = stroke;
      op.last = last;
      this.live = this.#prepare(stroke, false);
    } else {
      shape = moveHandle(op.before.shape, op.index, c.b);
      stroke = shapeStroke(op.before.id, shape, op.before.pen, op.before.seed);
      this.shapeDraft = stroke;
    }
    this.shapeHint = { at: c.b, text: measure(shape), snapped: onInk ? "on ink" : c.snapped !== null ? `snapped ${c.snapped}°` : null };
  }

  #endShape(): void {
    const op = this.#shapeOp!;
    this.#shapeOp = null;
    this.shapeHint = null;
    this.live = null;
    if (op.kind === "draw") {
      const d = op.draft;
      const len = d?.shape ? Math.hypot(d.shape.b.x - d.shape.a.x, d.shape.b.y - d.shape.a.y) : 0;
      // Axes need a box with room in it both ways; a thinner drag is a tap.
      const room = d?.shape?.kind !== "axes" || Math.min(Math.abs(d.shape.b.x - d.shape.a.x), Math.abs(d.shape.b.y - d.shape.a.y)) >= MIN_AXES;
      if (d && len >= MIN_SHAPE && room && !this.readonly) {
        this.doc.add(d);
        this.#changed();
        this.shapeSel = d.id;
        if (this.#shapeTool?.backAfter) this.backToPen();
      } else {
        // A tap: pick the topmost shape under the pen, or let go of the one picked.
        const tol = this.#snapRadius;
        const hit = [...this.doc.strokes].reverse().find((s) => s.shape && hitShape(s.shape, s.pen.size, op.a, tol));
        this.shapeSel = hit?.id ?? null;
      }
      return;
    }
    const d = this.shapeDraft;
    this.shapeDraft = null;
    if (d && !this.readonly) {
      this.doc.edit([d]);
      this.#changed();
      if (op.kind === "move" || this.tool === "lasso") this.#lassoDone();
    }
  }

  /** Changes the picked shape: its kind, fill, ink or width (one undo step). */
  editShapeStyle(patch: { kind?: ShapeKind; fill?: ShapeFill; ink?: InkRef; mm?: number }): boolean {
    const s = this.editShape;
    if (!s || this.readonly) return false;
    const shape: Shape = { ...s.shape, ...(patch.kind ? { kind: patch.kind } : {}), ...(patch.fill ? { fill: patch.fill } : {}) };
    if (shape.kind === "axes" && !shape.axes) shape.axes = newAxes(this.settings.axes, shape.a, shape.b);
    const pen = shapePenMm(patch.ink ?? s.pen.ink, patch.mm ?? unitsToMm(s.pen.size));
    this.doc.edit([shapeStroke(s.id, shape, pen, s.seed)]);
    this.#changed();
    return true;
  }

  // ---------- axes ----------
  /** The one set of axes in the lasso's selection (for "Edit axes…" in its menu), if there is exactly one. */
  get selectionAxes(): string | null {
    const ids = new Set(this.liveSelection);
    const axes = this.doc.strokes.filter((s) => ids.has(s.id) && s.shape?.kind === "axes");
    return axes.length === 1 ? axes[0]!.id : null;
  }
  /** The axes whose panel shows: picked with the shape tool, or opened from the lasso's menu. */
  get axesPanel(): (Stroke & { shape: Shape }) | null {
    void this.docVersion;
    if (this.tool === "shape") {
      const s = this.editShape;
      return s?.shape.kind === "axes" && !this.shapeDraft ? s : null;
    }
    const id = this.axesMenuId;
    if (this.tool !== "lasso" || !id || this.drag || !this.liveSelection.includes(id)) return null;
    const s = this.doc.strokes.find((x) => x.id === id);
    return s?.shape?.kind === "axes" ? (s as Stroke & { shape: Shape }) : null;
  }
  /** "Edit axes…" in the selection's menu. */
  openAxesPanel(): boolean {
    const id = this.selectionAxes;
    this.selectionMenuAt = null;
    this.axesMenuId = id;
    return id !== null;
  }
  /** Closing the panel: with the shape tool, that lets go of the axes too. */
  closeAxesPanel(): void {
    if (this.tool === "shape") this.shapeSel = null;
    this.axesMenuId = null;
  }
  /** Changes axes (by id): their ranges, ticks, grid or marks (one undo step). A range must run upwards. */
  editAxes(id: string, patch: Partial<Axes>): boolean {
    if (this.readonly) return false;
    const s = this.doc.strokes.find((x) => x.id === id);
    if (!s?.shape?.axes || s.shape.kind !== "axes") return false;
    const axes: Axes = { ...s.shape.axes, ...patch };
    const ok = (r: [number, number]) => Number.isFinite(r[0]) && Number.isFinite(r[1]) && r[0] < r[1];
    if (!ok(axes.x) || !ok(axes.y)) return false;
    this.doc.edit([shapeStroke(s.id, { ...s.shape, axes }, s.pen, s.seed)]);
    this.#changed();
    return true;
  }

  /** Redraws the selected strokes with a pen of the case (by id). */
  restyleWith(id: string): boolean {
    this.applyId = id;
    return this.applyPen();
  }

  /** Redraws the selected strokes with a pen (undoable). */
  applyPen(): boolean {
    if (this.readonly || !this.liveSelection.length) return false;
    this.doc.restyle(this.liveSelection, this.penFor(this.applyId ?? this.lastPen));
    this.#changed();
    this.#lassoDone();
    return true;
  }

  #changed(): void {
    this.docVersion = this.doc.version;
    this.#d.changed();
  }

  /** Pen-down with a selection: a corner scales, the stem's handle turns, inside moves. */
  #startSelectionOp(s: RawSample): boolean {
    this.selectionMenuAt = null;
    const f = this.selectionFrame;
    if (!f || this.readonly) return false;
    const r = HANDLE_PX / this.inputView.scale;
    const near = (p: Vec) => Math.hypot(p.x - s.x, p.y - s.y) <= r;
    const downScreen = pageToScreen(this.inputView, s);
    const base = { start: { x: s.x, y: s.y }, frame: f, travel: 0, downScreen };
    const scale = this.inputView.scale;
    const xs = f.corners.map((p) => p.x), ys = f.corners.map((p) => p.y);
    const small = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * scale < 3 * HANDLE_PX;
    const inside = this.#insideSelection(s);
    if (near(rotateHandleAt(f, scale))) this.#selOp = { ...base, kind: "rotate", corner: -1 };
    else if (small && inside) this.#selOp = { ...base, kind: "move", corner: -1 };
    else {
      const corner = f.corners.findIndex(near);
      if (corner >= 0) this.#selOp = { ...base, kind: "scale", corner };
      else if (inside) this.#selOp = { ...base, kind: "move", corner: -1 };
      else return false;
    }
    this.drag = { ...IDENTITY };
    return true;
  }

  #moveSelectionOp(p: Vec): void {
    const op = this.#selOp!;
    const sp = pageToScreen(this.inputView, p);
    op.travel = Math.max(op.travel, Math.hypot(sp.x - op.downScreen.x, sp.y - op.downScreen.y));
    const f = op.frame;
    if (op.kind === "move") {
      this.drag = { ...IDENTITY, dx: p.x - op.start.x, dy: p.y - op.start.y };
    } else if (op.kind === "scale") {
      const opposite = f.corners[(op.corner + 2) % 4]!, from = f.corners[op.corner]!;
      const d0 = Math.hypot(from.x - opposite.x, from.y - opposite.y);
      const k = d0 > 1e-9 ? Math.hypot(p.x - opposite.x, p.y - opposite.y) / d0 : 1;
      this.drag = { ...IDENTITY, pivot: opposite, scale: Math.min(20, Math.max(0.05, k)) };
    } else {
      const c = f.centre;
      let a = Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(op.start.y - c.y, op.start.x - c.x);
      const step = (ROTATE_SNAP_DEG * Math.PI) / 180;
      const near = Math.round(a / step) * step;
      if (Math.abs(near - a) <= (ROTATE_SNAP_TOL_DEG * Math.PI) / 180) a = near;
      this.drag = { ...IDENTITY, pivot: c, rot: a };
    }
  }

  #endSelectionOp(): void {
    const op = this.#selOp!;
    const t = this.drag;
    this.#selOp = null;
    this.drag = null;
    if (op.travel < TAP_PX) {
      // A tap: on the selection it opens the menu (below it), and nothing moves.
      if (op.kind === "move") {
        const bottom = op.frame.corners.reduce((a, b) => (b.y > a.y ? b : a));
        const s = pageToScreen(this.inputView, { x: op.frame.centre.x, y: bottom.y });
        this.selectionMenuAt = { x: s.x, y: s.y + 8 };
      }
      return;
    }
    if (t) this.transformSelection(t);
  }

  /** Moves, scales, turns or flips the selection (one undo step). */
  transformSelection(t: Transform): boolean {
    if (this.readonly) return false;
    const ids = new Set(this.liveSelection);
    const sel = this.doc.strokes.filter((s) => ids.has(s.id));
    if (!sel.length) return false;
    this.doc.edit(transformStrokes(sel, t));
    this.#changed();
    this.#lassoDone();
    return true;
  }

  // ---------- clipboard ----------
  get #selected(): Stroke[] {
    const ids = new Set(this.liveSelection);
    return this.doc.strokes.filter((s) => ids.has(s.id));
  }

  /** The middle of the page in view, in page units. */
  get #viewCentre(): Vec {
    const a = this.layout.pageArea;
    return screenToPage(this.pageT, { x: a.x + a.w / 2, y: a.y + a.h / 2 });
  }

  /** New strokes on top, selected, with the lasso in hand (when the case has one). */
  #placeSelected(strokes: Stroke[]): void {
    this.doc.insert(strokes);
    this.#changed();
    const lasso = firstOfKind(this.settings.tools, "lasso");
    if (lasso && this.tool !== "lasso") this.setTool(lasso.id);
    this.selection = strokes.map((s) => s.id);
    this.applyId = null;
  }

  /** Copies the selection (and the files of its pictures) to Vellum's clipboard. */
  async copy(): Promise<boolean> {
    const sel = this.#selected;
    if (!sel.length) return false;
    const files = new Map<string, Uint8Array>();
    for (const s of sel) {
      if (!s.image || files.has(s.image.asset)) continue;
      const data = await this.#d.loadAsset?.(s.image.asset).catch(() => null);
      if (data) files.set(s.image.asset, data);
    }
    const id = crypto.randomUUID();
    clipboard.set({ id, strokes: sel, assets: files, box: clipBox(sel), fromNote: this.doc.id });
    // A marker on the system clipboard: a picture copied elsewhere after this replaces it, and wins a paste.
    try {
      void globalThis.navigator?.clipboard?.writeText(`vellum-clip:${id}`).catch(() => undefined);
    } catch {
      // No system clipboard: Vellum's own still works.
    }
    return true;
  }

  async cut(): Promise<boolean> {
    if (this.readonly || !(await this.copy())) return false;
    this.doc.remove(this.liveSelection);
    this.selection = [];
    this.#changed();
    return true;
  }

  /** Pastes Vellum's clipboard: nudged in the note it came from, centred in view in another. */
  async paste(): Promise<boolean> {
    const c = clipboard.current;
    if (!c || this.readonly) return false;
    const here = c.fromNote === this.doc.id;
    if (!here) {
      for (const [name, data] of c.assets) {
        await this.#d.saveAsset?.(name, data);
        assets.put(name, data, c.strokes.find((s) => s.image?.asset === name)?.image?.mime ?? "image/png");
      }
    }
    this.#placeSelected(pasteStrokes(c, here ? null : this.#viewCentre, PASTE_OFFSET));
    return true;
  }

  /** Copies of the selection, nudged, selected. */
  duplicate(): boolean {
    const sel = this.#selected;
    if (!sel.length || this.readonly) return false;
    this.#placeSelected(pasteStrokes({ id: "", strokes: sel, assets: new Map(), box: clipBox(sel), fromNote: this.doc.id }, null, PASTE_OFFSET));
    return true;
  }

  /** A picture (w×h pixels) placed at `at` (or the middle of the view): its file is saved first. */
  async pasteImage(data: Uint8Array, mime: string, w: number, h: number, at?: Vec): Promise<boolean> {
    if (this.readonly || !this.#d.saveAsset) return false;
    const name = await assetName(data, mime.split("/")[1] ?? "png");
    await this.#d.saveAsset(name, data);
    assets.put(name, data, mime);
    const g = imageAt(name, mime, w, h, at ?? this.#viewCentre, PAGE_WIDTH * IMAGE_MAX_SHARE);
    this.#placeSelected([imageStroke(crypto.randomUUID(), g, this.doc.strokes.length + 1)]);
    return true;
  }

  /** Mirrors the selection left-right ("x") or top-bottom ("y") about its centre. */
  flipSelection(axis: "x" | "y"): boolean {
    const b = this.selectionRest;
    if (!b) return false;
    return this.transformSelection({ ...IDENTITY, pivot: { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }, flipX: axis === "x", flipY: axis === "y" });
  }

  #insideSelection(p: Vec): boolean {
    const b = this.selectionRest;
    if (!b) return false;
    const pad = 6 / this.inputView.scale;
    return p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
  }

  // ---------- space ----------
  /** "Insert or remove space": the next pen gesture drags space open (down) or shut (up); the tool in hand stays. */
  startSpace(): boolean {
    if (this.readonly) return false;
    this.router.abort();
    this.selectionMenuAt = null;
    this.spaceArmed = true;
    return true;
  }

  /** Leaves space mode; a drag under way is dropped and nothing moves. */
  cancelSpace(): void {
    this.#spaceOp = null;
    if (this.router.active()) this.router.abort();
    this.spaceArmed = false;
    this.space = null;
    this.shapeHint = null;
  }

  /** While armed, where a press would put the guide (under the pen); during a drag, the guide. */
  get spaceGuide(): number | null {
    if (this.space) return this.space.guide;
    const h = this.spaceArmed ? this.hover : null;
    return h ? guideAt(spaceGrid(this.doc.layout, this.pitch), h.y) : null;
  }

  #startSpace(s: RawSample): void {
    const grid = spaceGrid(this.doc.layout, this.pitch);
    const guide = guideAt(grid, s.y);
    this.#spaceOp = { grid, plan: planSpace(grid, this.doc.strokes, guide), y0: s.y };
    this.space = { guide, lines: 0, target: guide, stopped: false, moves: [] };
    this.#spaceHint(s, 0, false);
  }

  #moveSpace(p: Vec): void {
    const op = this.#spaceOp;
    if (!op) return;
    const want = snapLines(op.grid, p.y - op.y0);
    const lines = Math.max(op.plan.minLines, want);
    const stopped = want < lines;
    if (this.space?.lines !== lines) {
      const moves = spaceMoves(op.grid, op.plan, lines).map((m) => ({ id: m.stroke.id, dy: m.dy }));
      this.space = { guide: op.plan.guide, lines, target: shiftTop(op.grid, op.plan.guide, lines), stopped, moves };
    } else if (this.space.stopped !== stopped) this.space = { ...this.space, stopped };
    this.#spaceHint(p, lines, stopped);
  }

  #spaceHint(at: Vec, lines: number, stopped: boolean): void {
    const n = Math.abs(lines);
    const text = lines > 0 ? `Insert ${n} line${n === 1 ? "" : "s"}` : lines < 0 ? `Remove ${n} line${n === 1 ? "" : "s"}` : "Down inserts space, up removes it";
    this.shapeHint = { at: { x: at.x, y: at.y }, text, snapped: stopped ? "up to the ink above" : null };
  }

  /** Lift: one undo step moves everything below; the note grows to the sheets the content reaches. */
  #endSpace(): void {
    const op = this.#spaceOp;
    const lines = this.space?.lines ?? 0;
    this.#spaceOp = null;
    this.space = null;
    this.spaceArmed = false;
    this.shapeHint = null;
    if (!op || !lines || this.readonly) return;
    const moved = applySpace(spaceMoves(op.grid, op.plan, lines));
    if (!moved.length) return;
    this.doc.edit(moved);
    const low = lowestY(moved);
    if (Number.isFinite(low)) this.doc.ensureSheets(sheetOf(this.doc.layout, low) + 1);
    this.#changed();
  }

  // ---------- gestures ----------
  /** Screen point → page units, through the view frozen at pen-down. */
  toPage(cx: number, cy: number): Vec {
    return screenToPage(this.input.view(), { x: cx, y: cy });
  }

  /** May a pen-down at this screen point start a gesture? Also notes where it lands. */
  accept(cx: number, cy: number): boolean {
    const t = this.#writable({ x: cx, y: cy });
    if (!t || (this.readonly && !this.panHeld && t !== "box")) return false;
    this.#target = t;
    return true;
  }

  #start(t: Gesture, s: RawSample): void {
    this.input.freeze();
    this.inGesture = true;
    this.selectionMenuAt = null;
    if (t === "space") return this.#startSpace(s);
    if ((t === "shape" || t === "lasso") && this.#startShapeEdit(s, t)) return;
    if (t === "shape") {
      this.#snapPts = this.#shapeTool?.snap ? inkPoints(this.doc.strokes) : [];
      const a = snapToPoint(s, this.#snapPts, this.#snapRadius) ?? { x: s.x, y: s.y };
      this.#shapeOp = { kind: "draw", a, last: a, draft: null };
      // A new shape lets go of the picked one (a tap picks one again).
      this.shapeSel = null;
      return;
    }
    if (t === "pan") {
      const v = this.input.view();
      this.pan = { screen: pageToScreen(v, s), scale: v.scale, box: this.box, cam: this.cam };
    } else if (t === "box") {
      this.boxDrag = { start: s, box: this.box };
    } else if (isWriting(t)) {
      // The zoom the pen moves at (frozen for the gesture): the tidy works at that size.
      this.#current = { raw: [s], pen: this.penFor(this.activeId), seed: this.doc.strokes.length + 1, hand: this.inputView.scale };
      this.live = this.#prepare(this.#current, false);
    } else if (t === "eraser") {
      this.#eraserPath = [s];
      if (this.eraser?.mode !== "stroke") {
        this.eraseView = this.doc.strokes;
        this.#cutAlong([s]);
      } else this.erasing = new Set(eraserHits(this.prepared, this.#eraserPath, this.eraserRadius));
    } else if (this.#startSelectionOp(s)) {
      // Moving, scaling or turning the selection.
    } else {
      this.selection = [];
      this.applyId = null;
      this.lassoPath = [s];
      this.#lassoStart = s;
    }
  }

  /** Pixel eraser: cuts the strokes the new part of the eraser path crosses. */
  #cutAlong(segment: Vec[]): void {
    const view = this.eraseView;
    if (!view) return;
    const hit = new Set(eraserHits(this.prepared, segment, this.eraserRadius + 2));
    if (!hit.size) return;
    let changed = false;
    const next = view.flatMap((s) => {
      if (!hit.has(s.id)) return [s];
      const pieces = eraseStroke(s, segment, this.eraserRadius, () => crypto.randomUUID());
      if (!pieces) return [s];
      changed = true;
      const orig = this.#pieceOf.get(s.id) ?? s.id;
      const had = this.#cuts.get(orig);
      this.#cuts.set(orig, had ? had.flatMap((p) => (p.id === s.id ? pieces : [p])) : pieces);
      for (const p of pieces) this.#pieceOf.set(p.id, orig);
      return pieces;
    });
    if (changed) this.eraseView = next;
  }

  #move(t: Gesture, samples: RawSample[], predicted: RawSample[]): void {
    const last = samples[samples.length - 1];
    if (!last) return;
    if (t === "space") return this.#moveSpace(last);
    if (this.#shapeOp) return this.#moveShape(last);
    if (t === "box") {
      const d = this.boxDrag;
      if (d) this.#setBoxQuiet(moveBox(d.box, last.x - d.start.x, last.y - d.start.y, this.env));
    } else if (t === "pan") {
      const p = this.pan;
      if (!p) return;
      const sp = pageToScreen(this.input.view(), last);
      const dx = (sp.x - p.screen.x) / p.scale;
      const dy = (sp.y - p.screen.y) / p.scale;
      if (this.strip && this.#target === "strip") this.#setBox(moveBox(p.box, -dx, -dy, this.env));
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
      if (this.eraseView) return this.#cutAlong(segment);
      const hits = eraserHits(this.prepared, segment, this.eraserRadius).filter((id) => !this.erasing.has(id));
      if (hits.length) this.erasing = new Set([...this.erasing, ...hits]);
    } else if (this.#selOp) {
      this.#moveSelectionOp(last);
    } else if (this.lassoPath.length) {
      const a = this.#lassoStart;
      if (isLasso(this.item) && this.item.mode === "rect" && a) {
        this.lassoPath = [a, { x: last.x, y: a.y }, last, { x: a.x, y: last.y }];
      } else this.lassoPath = [...this.lassoPath, ...samples];
    }
  }

  #end(t: Gesture): void {
    this.input.release();
    this.inGesture = false;
    if (t === "space") return this.#endSpace();
    if (this.#shapeOp) return this.#endShape();
    if (t === "pan") {
      this.pan = null;
      return;
    }
    if (t === "box") {
      this.boxDrag = null;
      this.#setBox(this.box);
      return;
    }
    if (isWriting(t)) return this.#commit();
    if (t === "eraser") {
      let erased = false;
      if (this.eraseView) {
        if (this.#cuts.size) {
          this.doc.replace([...this.#cuts].map(([id, after]) => ({ id, after })));
          this.#changed();
          erased = true;
        }
        this.eraseView = null;
        this.#cuts.clear();
        this.#pieceOf.clear();
      }
      if (this.erasing.size) {
        this.doc.remove([...this.erasing]);
        this.#changed();
        erased = true;
      }
      this.#eraserPath = [];
      this.erasing = new Set();
      if (erased && this.eraser?.backAfter && this.tool === "eraser") this.backToPen();
    } else if (this.#selOp) {
      this.#endSelectionOp();
    } else if (this.lassoPath.length) {
      this.selection = lassoSelect(this.prepared, this.lassoPath);
      this.lassoPath = [];
      this.#lassoStart = null;
    }
  }

  #commit(): void {
    const c = this.#current;
    this.#current = null;
    this.live = null;
    if (!c) return;
    this.doc.add({ id: crypto.randomUUID(), raw: c.raw, pen: c.pen, seed: c.seed, hand: c.hand });
    this.#changed();
    // Only writing in the strip moves the strip along; writing on the page leaves it be.
    if (!this.strip || this.#target !== "strip") return;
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
        // The notebooks sidebar; in Focus it brings the desk back first.
        if (this.focus) {
          this.setFocus(false);
          this.setSidebar(true);
        } else this.setSidebar(!this.sidebar);
        return true;
      case "settings":
      case "penLab":
      case "calculator":
        this.router.abort();
        this.#d.open(a);
        return true;
      case "toggleMode":
        this.setStrip(!this.strip);
        return true;
      case "focus":
        this.setFocus(!this.focus);
        return true;
      case "prevSheet":
        return this.goToSheet(this.sheet - 1);
      case "nextSheet":
        return this.goToSheet(this.sheet + 1);
      case "showTools":
        if (!this.focus) return false;
        this.dockOpen = !this.dockOpen;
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
        const t = nthItem(this.settings.tools, Number(a.slice(4)));
        if (t) this.pick(t.id);
        return t !== null;
      }
      case "eraser":
      case "lasso":
        this.#toggle(a);
        return true;
      case "applyPen":
        return this.applyPen();
      case "sizeUp":
      case "sizeDown":
        return this.stepWidth(a === "sizeUp" ? 1 : -1);
      case "size1":
      case "size2":
      case "size3":
      case "size4":
      case "size5":
        return this.sizePreset(Number(a.slice(4)));
      case "copy":
        if (!this.liveSelection.length) return false;
        void this.copy();
        return true;
      case "cut":
        if (!this.liveSelection.length || this.readonly) return false;
        void this.cut();
        return true;
      case "paste":
        // The browser's paste event does the pasting (it can see pictures on the system clipboard).
        return false;
      case "duplicate":
        return this.duplicate();
      case "deleteSelection":
        if (!this.readonly && this.tool === "shape" && this.editShape) {
          this.doc.remove([this.editShape.id]);
          this.shapeSel = null;
          this.#changed();
          return true;
        }
        if (this.readonly || !this.liveSelection.length) return false;
        this.doc.remove(this.liveSelection);
        this.selection = [];
        this.#changed();
        this.#lassoDone();
        return true;
      case "escape":
        if (this.spaceArmed || this.space) this.cancelSpace();
        else if (this.shapeSel) this.shapeSel = null;
        else if (this.liveSelection.length) {
          this.selection = [];
          this.applyId = null;
        } else if (this.focus) this.setFocus(false);
        else if (!isWriting(this.tool)) this.backToPen();
        else return false;
        return true;
      case "advance":
        if (this.strip) this.#advance();
        else this.#setCam({ ...this.cam, y: this.cam.y + (0.5 * this.layout.pageArea.h) / this.pageT.scale });
        return true;
      case "newLine":
        if (this.strip) this.#newLine();
        return this.strip;
      case "zoomIn":
      case "zoomOut":
        if (this.strip) this.setZoomLines(this.box.lines + (a === "zoomIn" ? -0.2 : 0.2));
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
        if (this.strip) this.#setBox(moveBox(this.box, dx * this.box.w, dy * this.pitch, this.env));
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
    // A touchpad pinch arrives as Ctrl+wheel: it zooms whatever is under the fingers.
    const factor = e.ctrlKey ? wheelZoomFactor(e.deltaY, e.deltaMode) : 1;
    const overStrip = this.strip && inRect(this.stripRect, { x: e.clientX, y: e.clientY });
    if (overStrip) {
      // Over the strip: pinch changes its magnification; scrolling moves it a line.
      if (e.ctrlKey) this.setZoomLines(this.box.lines / factor);
      else this.#setBox(moveBox(this.box, 0, Math.sign(e.deltaY) * this.pitch, this.env));
      return;
    }
    const area = this.layout.pageArea;
    if (e.ctrlKey) this.#setCam(zoomAt(area, this.cam, factor, { x: e.clientX, y: e.clientY }));
    else {
      const px = e.deltaMode === 0 ? 1 : 40;
      // Shift turns a mouse wheel sideways; a touchpad sends deltaX itself.
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      this.#setCam(panBy(area, this.cam, dx * px, dy * px));
    }
  }
}
