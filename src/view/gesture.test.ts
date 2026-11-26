import { describe, expect, it } from "vitest";
import { gestureRouter } from "./gesture";
import type { RawSample } from "../engine/types";

const s: RawSample = { x: 1, y: 2, p: 0.5, t: 0 };

describe("gestureRouter", () => {
  function setup() {
    let tool = "pen";
    const log: string[] = [];
    const r = gestureRouter(() => tool, {
      start: (t) => log.push(`start:${t}`),
      move: (t) => log.push(`move:${t}`),
      end: (t) => log.push(`end:${t}`),
    });
    return { r, log, setTool: (t: string) => (tool = t) };
  }

  it("keeps the tool a gesture started with, even if the tool changes mid-stroke", () => {
    const { r, log, setTool } = setup();
    r.onStart(s);
    setTool("eraser");
    r.onMove([s], []);
    r.onEnd();
    expect(log).toEqual(["start:pen", "move:pen", "end:pen"]);
  });

  it("abort finishes an active gesture exactly once", () => {
    const { r, log } = setup();
    r.onStart(s);
    r.abort();
    r.abort();
    r.onMove([s], []);
    r.onEnd();
    expect(log).toEqual(["start:pen", "end:pen"]);
    expect(r.active()).toBe(false);
  });

  it("abort does nothing when no gesture is active", () => {
    const { r, log } = setup();
    r.abort();
    expect(log).toEqual([]);
  });
});
