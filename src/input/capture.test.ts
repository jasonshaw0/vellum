import { describe, expect, it } from "vitest";
import { attachPenCapture } from "./capture";

// A minimal stand-in for an HTMLElement: an EventTarget with style and pointer capture.
function fakeElement() {
  const el = new EventTarget() as EventTarget & { style: { touchAction: string }; setPointerCapture(id: number): void };
  el.style = { touchAction: "" };
  el.setPointerCapture = () => {};
  return el;
}

function pointer(type: string, init: Record<string, unknown>) {
  const e = new Event(type);
  const props = { pointerType: "pen", pointerId: 1, button: 0, buttons: 1, clientX: 0, clientY: 0, pressure: 0.5, ...init };
  for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v });
  return e;
}

describe("attachPenCapture", () => {
  it("ends the stroke when pointer capture is lost, and accepts the next stroke", () => {
    const el = fakeElement();
    const log: string[] = [];
    attachPenCapture(el as unknown as HTMLElement, (x, y) => ({ x, y }), {
      onStart: () => log.push("start"),
      onMove: () => log.push("move"),
      onEnd: () => log.push("end"),
      onCancel: () => log.push("cancel"),
    });
    el.dispatchEvent(pointer("pointerdown", {}));
    el.dispatchEvent(pointer("lostpointercapture", {}));
    el.dispatchEvent(pointer("pointermove", { buttons: 0 }));
    el.dispatchEvent(pointer("pointerdown", { pointerId: 2 }));
    expect(log).toEqual(["start", "end", "start"]);
  });

  it("does not capture or start a stroke where accept says no", () => {
    const el = fakeElement();
    const log: string[] = [];
    let captured = 0;
    el.setPointerCapture = () => void captured++;
    attachPenCapture(
      el as unknown as HTMLElement,
      (x, y) => ({ x, y }),
      { onStart: () => log.push("start"), onMove: () => log.push("move"), onEnd: () => log.push("end"), onCancel: () => log.push("cancel") },
      (x) => x >= 100,
    );
    el.dispatchEvent(pointer("pointerdown", { clientX: 50 }));
    el.dispatchEvent(pointer("pointermove", { clientX: 150 }));
    el.dispatchEvent(pointer("pointerup", { clientX: 150, buttons: 0 }));
    expect(log).toEqual([]);
    expect(captured).toBe(0);
    el.dispatchEvent(pointer("pointerdown", { clientX: 150 }));
    expect(log).toEqual(["start"]);
    expect(captured).toBe(1);
  });
});
