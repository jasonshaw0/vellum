// Routes one pen gesture (down, moves, up) to the tool that was active at pen-down,
// so pressing a tool button mid-stroke cannot split a gesture between two tools.
import type { CaptureHandlers } from "../input/capture";
import type { RawSample } from "../engine/types";

export interface GestureHandlers<T> {
  start(tool: T, s: RawSample): void;
  move(tool: T, samples: RawSample[], predicted: RawSample[]): void;
  end(tool: T): void;
}

export interface GestureRouter extends CaptureHandlers {
  active(): boolean;
  /** Ends the gesture in progress, if any (e.g. before input is detached). */
  abort(): void;
}

export function gestureRouter<T>(currentTool: () => T, h: GestureHandlers<T>): GestureRouter {
  let tool: T | null = null;
  let active = false;
  const finish = () => {
    if (!active) return;
    active = false;
    h.end(tool as T);
    tool = null;
  };
  return {
    onStart(s) {
      finish();
      tool = currentTool();
      active = true;
      h.start(tool, s);
    },
    onMove(samples, predicted) {
      if (active) h.move(tool as T, samples, predicted);
    },
    onEnd: finish,
    onCancel: finish,
    active: () => active,
    abort: finish,
  };
}
