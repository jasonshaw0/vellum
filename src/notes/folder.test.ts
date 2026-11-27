import { describe, expect, it } from "vitest";
import { classifyFolder } from "./folder";
import { MemoryStore } from "./memoryStore";
import { trashName } from "./paths";
import { errorReason, StoreError } from "./store";

describe("classifyFolder", () => {
  it("tells new, Vellum and other folders apart", () => {
    expect(classifyFolder([])).toBe("new");
    expect(classifyFolder(["courses", "pens.json", "x.tmp"])).toBe("new");
    expect(classifyFolder(["vellum.json", "Desktop.ini"])).toBe("vellum");
    expect(classifyFolder(["pcnotes.json", "courses"])).toBe("vellum");
    expect(classifyFolder([".pcnotes-probe"])).toBe("new");
    expect(classifyFolder(["Music"])).toBe("other");
  });
});

describe("trashName", () => {
  it("is a timestamped, tagged name in trash/", () => {
    const n = trashName("course.json", "unreadable", new Date(Date.UTC(2026, 10, 26, 10, 4, 5, 123)));
    expect(n.startsWith("trash/")).toBe(true);
    expect(n.endsWith("-unreadable-course.json")).toBe(true);
  });
});

describe("MemoryStore", () => {
  it("refuses to move onto an existing path", async () => {
    const s = new MemoryStore();
    await s.write("a.json", "1");
    await s.write("b.json", "2");
    await expect(s.move("a.json", "b.json")).rejects.toThrow();
  });

  it("lists folders and files directly inside a folder", async () => {
    const s = new MemoryStore();
    await s.write("courses/c1/course.json", "{}");
    await s.write("vellum.json", "{}");
    const names = (await s.list("")).map((e) => `${e.name}:${e.dir}`).sort();
    expect(names).toEqual(["courses:true", "vellum.json:false"]);
  });
});

describe("errorReason", () => {
  it("names the cause in a few words", () => {
    expect(errorReason(new StoreError("full", "x"))).toBe("disk is full");
    expect(errorReason("missing: gone")).toBe("notes folder missing");
    expect(errorReason(new Error("boom"))).toBe("could not write");
    expect(errorReason("unreadable: bad bytes")).toBe("a file can't be read");
  });
});
