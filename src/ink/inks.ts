// Inks: strokes and tools store an ink by name, so each theme can show it in its own
// shade (navy turns periwinkle on Lamplight paper). A custom ink is a plain hex and
// looks the same in every theme.
import { COLORS, INK_TOKENS, type ColorName, type Theme } from "../styles/tokens";

export type InkName = (typeof INK_TOKENS)[number];
/** A named ink, or a custom colour as "#rrggbb". */
export type InkRef = InkName | `#${string}`;

export const INK_NAMES: readonly InkName[] = INK_TOKENS;

/** The inks offered in the tool case, in the design's order (highlight is the highlighter's own). */
export const CASE_INKS: readonly InkName[] = ["navy", "carbon", "oxblood", "vermilion", "amber", "yellow", "fir", "teal", "blue", "violet", "grey"];
/** The minimal toolbar's short palette. */
export const MINI_INKS: readonly InkName[] = ["navy", "carbon", "oxblood", "blue", "yellow"];

export const INK_LABELS: Record<InkName, string> = {
  navy: "Ink blue",
  carbon: "Carbon",
  oxblood: "Oxblood",
  fir: "Fir",
  brass: "Brass",
  vermilion: "Vermilion",
  amber: "Amber",
  yellow: "Yellow",
  teal: "Teal",
  blue: "Blue",
  violet: "Violet",
  grey: "Grey",
  highlight: "Butter",
};

const HEX = /^#[0-9a-f]{6}$/i;

export function isInkName(v: unknown): v is InkName {
  return typeof v === "string" && (INK_TOKENS as readonly string[]).includes(v);
}

/** A valid ink reference, or null. Hex is normalised to lower case. */
export function parseInk(v: unknown): InkRef | null {
  if (isInkName(v)) return v;
  if (typeof v === "string" && HEX.test(v)) return v.toLowerCase() as InkRef;
  return null;
}

function tokenOf(name: InkName): ColorName {
  return name === "highlight" ? "highlight" : (`ink-${name}` as ColorName);
}

/** The colour to paint an ink with in a theme. */
export function resolveInk(ref: InkRef, theme: Theme): string {
  return isInkName(ref) ? COLORS[theme][tokenOf(ref)] : ref;
}

/** A CSS value that follows the page's theme (for DOM swatches and previews). */
export function inkCss(ref: InkRef): string {
  return isInkName(ref) ? `var(--${tokenOf(ref)})` : ref;
}

export function inkLabel(ref: InkRef): string {
  return isInkName(ref) ? INK_LABELS[ref] : ref.toUpperCase();
}

/** Below 3:1 on light paper: fine for colouring, poor for writing. */
export function lowContrastOnPaper(ref: InkRef): boolean {
  return ref === "amber" || ref === "yellow" || ref === "vermilion";
}

/** The named ink closest to a hex colour in the light theme, if any is close enough. */
export function nearestInk(hex: string, maxDistance = 24): InkName | null {
  const rgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  if (!HEX.test(hex)) return null;
  const [r, g, b] = rgb(hex);
  let best: InkName | null = null;
  let bestD = Infinity;
  for (const n of INK_TOKENS) {
    const [r2, g2, b2] = rgb(COLORS.light[tokenOf(n)]);
    const d = Math.hypot(r - r2, g - g2, b - b2);
    if (d < bestD) [best, bestD] = [n, d];
  }
  return bestD <= maxDistance ? best : null;
}
