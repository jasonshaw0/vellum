import { describe, expect, it } from "vitest";
import { AssetCache } from "./assets";
import { paintOrder, type PreparedStroke } from "./prepared";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("the image cache", () => {
  it("can be waited on (export needs every picture before it draws)", async () => {
    let loads = 0;
    const cache = new AssetCache(async (n) => (loads++, n === "a.png" ? new Uint8Array([1]) : null), async () => ({ width: 7 }) as unknown as ImageBitmap);
    expect(cache.get("a.png", "image/png")).toBeNull();
    const [a, again, gone] = await Promise.all([cache.whenReady("a.png", "image/png"), cache.whenReady("a.png", "image/png"), cache.whenReady("gone.png", "image/png")]);
    expect((a as unknown as { width: number }).width).toBe(7);
    expect(again).toBe(a);
    expect(gone).toBeNull();
    expect(loads).toBe(2);
    expect(await cache.whenReady("a.png", "image/png")).toBe(a);
  });

  it("loads each file once and says when it is ready", async () => {
    let loads = 0, ready = 0;
    const cache = new AssetCache(
      async () => {
        loads++;
        return new Uint8Array([1, 2, 3]);
      },
      async () => ({ width: 3, height: 1 }) as unknown as ImageBitmap,
      () => ready++,
    );
    expect(cache.get("a.png", "image/png")).toBeNull();
    expect(cache.get("a.png", "image/png")).toBeNull();
    await tick();
    expect(loads).toBe(1);
    expect(ready).toBe(1);
    expect(cache.version).toBe(1);
    expect(cache.get("a.png", "image/png")).not.toBeNull();
  });

  it("a missing file is tried once, not again and again", async () => {
    let loads = 0;
    const cache = new AssetCache(async () => (loads++, null), async () => ({}) as ImageBitmap);
    cache.get("gone.png", "image/png");
    await tick();
    cache.get("gone.png", "image/png");
    await tick();
    expect(loads).toBe(1);
    expect(cache.get("gone.png", "image/png")).toBeNull();
  });

  it("bytes it is given need no load", async () => {
    let loads = 0;
    const cache = new AssetCache(async () => (loads++, null), async () => ({ width: 1 }) as unknown as ImageBitmap);
    cache.put("new.png", new Uint8Array([9]), "image/png");
    await tick();
    expect(cache.get("new.png", "image/png")).not.toBeNull();
    expect(loads).toBe(0);
  });
});

describe("paint order", () => {
  const p = (id: string, o: Partial<PreparedStroke> = {}): PreparedStroke => ({ id, geom: { points: [], bbox: { minX: 0, minY: 0, maxX: 0, maxY: 0 } }, pen: { layer: "ink" } as PreparedStroke["pen"], seed: 1, ...o });
  it("pictures first, then highlights, then ink, each in the order written", () => {
    const img = { geom: { asset: "a", mime: "image/png", a: { x: 0, y: 0 }, b: { x: 1, y: 1 }, rot: 0, flipX: false, flipY: false } };
    const list = [p("ink1"), p("img1", { image: img }), p("hl", { pen: { layer: "under" } as PreparedStroke["pen"] }), p("img2", { image: img }), p("ink2")];
    expect(paintOrder(list).map((x) => x.id)).toEqual(["img1", "img2", "hl", "ink1", "ink2"]);
  });
});
