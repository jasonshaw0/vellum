import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../settings/defaults";
import {
  ERASER, LASSO, syncPinned, slotId, marginList, movePinned, replacePinned, copyName, pushRecentColor,
  pin, unpin,
} from "./tray";

const T = (pinned: string[], known: string[] = pinned) => ({ ...DEFAULT_SETTINGS.tools, pinned, known });

describe("tray", () => {
  it("pins everything on first run, in order", () =>
    expect(syncPinned(T([], []), ["b:1", "b:2", "u:1", ERASER, LASSO]).pinned).toEqual(["b:1", "b:2", "u:1", ERASER, LASSO]));
  it("does not re-pin what you unpinned, but pins new pens at the end", () => {
    const t = syncPinned(T(["b:1", ERASER], ["b:1", "b:2", ERASER]), ["b:1", "b:2", ERASER, "u:new"]);
    expect(t.pinned).toEqual(["b:1", ERASER, "u:new"]);
  });
  it("drops deleted pens from the pins", () =>
    expect(syncPinned(T(["u:gone", "b:1"]), ["b:1"]).pinned).toEqual(["b:1"]));
  it("removes duplicate pins, keeping the first", () =>
    expect(syncPinned(T(["a", "a", "b"]), ["a", "b"]).pinned).toEqual(["a", "b"]));
  it("sets known to allIds without mutating the input", () => {
    const t = T(["a"], ["a"]);
    const r = syncPinned(t, ["a", "b"]);
    expect(r.known).toEqual(["a", "b"]);
    expect(t.known).toEqual(["a"]);
  });
  it("maps slots and ignores ones past the end", () => {
    expect(slotId(["a", "b"], 2)).toBe("b");
    expect(slotId(["a", "b"], 3)).toBeNull();
    expect(slotId(["a", "b"], 0)).toBeNull();
  });
  it("always shows the current tool in the margin", () => {
    expect(marginList(["a", "b"], "c")).toEqual(["a", "b", "c"]);
    expect(marginList(["a", "b"], "a")).toEqual(["a", "b"]);
  });
  it("reorders and replaces pins", () => {
    expect(movePinned(T(["a", "b", "c"]), 2, 0).pinned).toEqual(["c", "a", "b"]);
    expect(replacePinned(T(["a", "b"]), "a", "z").pinned).toEqual(["z", "b"]);
  });
  it("pins and unpins", () => {
    expect(pin(T(["a"]), "b").pinned).toEqual(["a", "b"]);
    expect(pin(T(["a"]), "a").pinned).toEqual(["a"]);
    expect(unpin(T(["a", "b"]), "a").pinned).toEqual(["b"]);
  });
  it("names copies", () => {
    expect(copyName("Ballpoint", ["Ballpoint"])).toBe("Ballpoint 2");
    expect(copyName("Ballpoint", ["Ballpoint", "Ballpoint 2"])).toBe("Ballpoint 3");
  });
  it("keeps recent colours short and unique", () => {
    expect(pushRecentColor(["#111111", "#222222"], "#222222")).toEqual(["#222222", "#111111"]);
    const many = ["1", "2", "3", "4", "5", "6", "7", "8"];
    expect(pushRecentColor(many, "9")).toEqual(["9", "1", "2", "3", "4", "5", "6", "7"]);
  });
});
