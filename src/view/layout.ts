// Where everything sits on the desk, for any window size. Measured from the wireframes at
// 1440 × 900 and scaled by the interface size `k` (chrome only: ink and paper are never
// scaled by it). Rects are in screen pixels.
import type { Rect } from "./mapper";

export interface DeskView {
  /** The writing strip is out. */
  strip: boolean;
  /** Focus: the page alone, no top bar, tool case, page map or sidebar. */
  focus: boolean;
  /** The notebooks sidebar is open on the left. */
  sidebar?: boolean;
}

export interface DeskLayout {
  /** Interface scale actually used. */
  k: number;
  topBar: Rect;
  /** The leather tool case (not in Focus). */
  rail: Rect | null;
  /** Where the page sheet sits; the sheet fills its width. */
  pageArea: Rect;
  /** Page map on the right (not in Focus). */
  nav: Rect | null;
  /** The writing strip, when it is out. */
  strip: Rect | null;
  /** The notebooks sidebar, when it is open. */
  sidebar: Rect | null;
}

/** Design sizes at k = 1 (CSS px of the 1440 × 900 wireframes). */
export const DESK = {
  edge: 24,
  topBar: 58,
  pageTop: 66,
  railTop: 93,
  railW: 100,
  /** The page starts right of the rail and its pens. */
  pageLeft: 184,
  navW: 56,
  navGap: 20,
  stripInset: 20,
  stripBottom: 10,
  stripGap: 16,
  focusPageX: 96,
  focusTop: 24,
  sidebarW: 288,
} as const;

/** Interface size for a window: grows with the window from 1× (1440 × 900) up to 1.75×, in eighths. */
export function autoScale(w: number, h: number): number {
  const raw = Math.min(w / 1440, h / 900);
  return Math.min(1.75, Math.max(1, Math.floor(raw * 8) / 8));
}

export function deskLayout(viewport: { w: number; h: number }, view: DeskView, opts: { stripHeight: number; k: number }): DeskLayout {
  const { w, h } = viewport;
  const k = opts.k;
  const d = (v: number) => Math.round(v * k);
  // The sidebar takes the left of the desk below the top bar; everything else moves over.
  const side = view.sidebar && !view.focus ? Math.min(d(DESK.sidebarW), Math.round(w * 0.3)) : 0;
  const strip = view.strip
    ? (() => {
        const sh = Math.max(d(120), Math.round(opts.stripHeight * h));
        return { x: side + d(DESK.stripInset), y: h - d(DESK.stripBottom) - sh, w: Math.max(1, w - side - 2 * d(DESK.stripInset)), h: sh };
      })()
    : null;

  if (view.focus) {
    const x = Math.min(d(DESK.focusPageX), Math.round(w * 0.08));
    const top = d(DESK.focusTop);
    const bottom = strip ? strip.y - d(DESK.stripGap) : h;
    return { k, topBar: { x: 0, y: 0, w, h: 0 }, rail: null, nav: null, strip, sidebar: null, pageArea: { x, y: top, w: Math.max(1, w - 2 * x), h: Math.max(1, bottom - top) } };
  }

  const topBar = { x: 0, y: 0, w, h: d(DESK.topBar) };
  const pageTop = d(DESK.pageTop);
  const pageBottom = strip ? strip.y - d(DESK.stripGap) : h - d(DESK.edge);
  const navX = w - d(DESK.navGap) - d(DESK.navW);
  const pageX = side + d(DESK.pageLeft);
  const pageArea = { x: pageX, y: pageTop, w: Math.max(1, navX - d(DESK.navGap) - pageX), h: Math.max(1, pageBottom - pageTop) };
  const railTop = d(DESK.railTop);
  return {
    k,
    topBar,
    rail: { x: side + d(DESK.edge), y: railTop, w: d(DESK.railW), h: Math.max(1, pageBottom - railTop) },
    nav: { x: navX, y: pageTop, w: d(DESK.navW), h: pageArea.h },
    pageArea,
    strip,
    sidebar: side ? { x: 0, y: topBar.h, w: side, h: h - topBar.h } : null,
  };
}

export function inRect(r: Rect | null, p: { x: number; y: number }): boolean {
  return !!r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
