// A pen's "look" is the cartoon it gets in the tool tray; it never affects how ink is drawn.
import type { PenPreset } from "./types";

export type PenLook = "ballpoint" | "fineliner" | "fountain" | "brush" | "pencil" | "marker" | "highlighter";

export const PEN_LOOKS: PenLook[] = ["ballpoint", "fineliner", "fountain", "brush", "pencil", "marker", "highlighter"];

export const isPenLook = (v: unknown): v is PenLook => typeof v === "string" && (PEN_LOOKS as string[]).includes(v);

export function lookOf(p: PenPreset): PenLook {
  if (isPenLook(p.look)) return p.look;
  if (p.id.startsWith("builtin:")) {
    const named = p.id.slice("builtin:".length);
    if (isPenLook(named)) return named;
  }
  switch (p.renderer) {
    case "nib":
      return "fountain";
    case "stamp":
      return "pencil";
    case "marker":
      return p.blend === "multiply" ? "highlighter" : "marker";
    default:
      return "ballpoint";
  }
}

/** Radius of the size dot on a tool's barrel. */
export function sizeDotRadius(size: number): number {
  return Math.max(1.6, Math.min(8, size * 0.45));
}
