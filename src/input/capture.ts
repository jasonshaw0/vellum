// Pointer events -> raw pen samples in page units.
import type { RawSample } from "../engine/types";

export interface CaptureHandlers {
  onStart(s: RawSample): void;
  /** `samples` are real reports (coalesced); `predicted` are for the live preview only, never store them. */
  onMove(samples: RawSample[], predicted: RawSample[]): void;
  onEnd(): void;
  onCancel(): void;
}

const MOUSE_PRESSURE = 0.5;

export function attachPenCapture(
  el: HTMLElement,
  toPage: (clientX: number, clientY: number) => { x: number; y: number },
  h: CaptureHandlers,
  /** Where a stroke may start; a pen-down elsewhere is not captured and starts nothing. */
  accept?: (clientX: number, clientY: number) => boolean,
): () => void {
  let active: number | null = null;

  const sample = (e: PointerEvent): RawSample => {
    const { x, y } = toPage(e.clientX, e.clientY);
    return { x, y, p: e.pointerType === "mouse" ? MOUSE_PRESSURE : e.pressure, t: e.timeStamp };
  };
  const accepted = (e: PointerEvent) => e.pointerType === "pen" || e.pointerType === "mouse";

  const down = (e: PointerEvent) => {
    if (!accepted(e) || e.button !== 0 || active !== null) return;
    if (accept && !accept(e.clientX, e.clientY)) return;
    active = e.pointerId;
    el.setPointerCapture(e.pointerId);
    e.preventDefault();
    h.onStart(sample(e));
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    if (e.buttons === 0) {
      // The pen lifted without us seeing pointerup (e.g. focus was stolen).
      active = null;
      h.onEnd();
      return;
    }
    const coalesced = e.getCoalescedEvents?.() ?? [];
    const predicted = e.getPredictedEvents?.() ?? [];
    h.onMove((coalesced.length ? coalesced : [e]).map(sample), predicted.map(sample));
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    h.onEnd();
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    h.onCancel();
  };
  const lost = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    h.onEnd();
  };
  const noMenu = (e: Event) => e.preventDefault();

  const prevTouchAction = el.style.touchAction;
  el.style.touchAction = "none";
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", cancel);
  el.addEventListener("lostpointercapture", lost);
  el.addEventListener("contextmenu", noMenu);

  return () => {
    el.style.touchAction = prevTouchAction;
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", cancel);
    el.removeEventListener("lostpointercapture", lost);
    el.removeEventListener("contextmenu", noMenu);
  };
}
