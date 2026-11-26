// Page units <-> CSS pixels. A ViewTransform shows the page region starting at
// `origin` inside `rect`: screen = (page - origin) * scale + rect.xy.
import type { Vec } from "../engine/types";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ViewTransform {
  rect: Rect;
  origin: Vec;
  scale: number;
}

export function pageToScreen(v: ViewTransform, p: Vec): Vec {
  return { x: (p.x - v.origin.x) * v.scale + v.rect.x, y: (p.y - v.origin.y) * v.scale + v.rect.y };
}

export function screenToPage(v: ViewTransform, s: Vec): Vec {
  return { x: (s.x - v.rect.x) / v.scale + v.origin.x, y: (s.y - v.rect.y) / v.scale + v.origin.y };
}
