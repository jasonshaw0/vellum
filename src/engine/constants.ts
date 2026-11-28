import { PAPER } from "../styles/tokens";

/** Width of a page in page units (CSS px at 100% zoom). A4 is 210 mm wide. */
export const PAGE_WIDTH = PAPER.pageWidth;
/** Default ruled line spacing in page units (about 7.5 mm). */
export const LINE_SPACING = PAPER.rulePitch;
/** Unruled band at the top of each sheet for the eyebrow, date and folio. */
export const HEADER_BAND = PAPER.headerBand;
/** Left edge of the page to the margin rule. */
export const MARGIN_INSET = PAPER.marginInset;
/** Page units per millimetre (only for showing sizes; ink is stored in page units). */
export const UNITS_PER_MM = PAGE_WIDTH / 210;
/** Distance between points of a finished centreline, in page units. */
export const RESAMPLE_SPACING = 1;
/** Pen speed (page units per ms) treated as "fast" by speed-dependent width. */
export const SPEED_REF = 1.4;

/**
 * Screen px per page unit at which engine-2 smoothing means what its numbers always meant:
 * the whole page fitted to a 1440×900 window (measured in controller.test.ts). Strokes
 * without a recorded hand scale are taken to be written at it.
 */
export const HAND_REF = 1.04;

export const mmToUnits = (mm: number) => mm * UNITS_PER_MM;
export const unitsToMm = (u: number) => u / UNITS_PER_MM;
