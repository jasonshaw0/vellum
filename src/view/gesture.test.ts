import { describe, expect, it } from "vitest";
import { gestureRouter, gestureView } from "./gesture";
import type { ViewTransform } from "./mapper";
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

describe("gestureView", () => {
  const view = (x: number, scale: number): ViewTransform => ({ rect: { x: 0, y: 500, w: 1000, h: 200 }, origin: { x, y: 0 }, scale });

  it("follows the live view while no gesture is active", () => {
    let live = view(0, 4);
    const g = gestureView(() => live);
    expect(g.view()).toBe(live);
    live = view(100, 4);
    expect(g.view()).toBe(live);
  });

  it("keeps the view from pen-down until the pen lifts, whatever the live view does", () => {
    let live = view(0, 4);
    const g = gestureView(() => live);
    const atDown = live;
    g.freeze();
    live = view(150, 3);
    expect(g.view()).toBe(atDown);
    g.release();
    expect(g.view()).toBe(live);
  });
});
