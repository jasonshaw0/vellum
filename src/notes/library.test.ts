import { describe, expect, it } from "vitest";
import { Library } from "./library";
import { MemoryStore } from "./memoryStore";
import { LEGACY_ROOT, ROOT, assetName, assetPath, courseFile, pageFile } from "./paths";

const now = () => new Date(Date.UTC(2026, 10, 26, 12));
const load = (s: MemoryStore) => Library.load(s, now);

async function sample() {
  const s = new MemoryStore();
  const lib = await load(s);
  const calc = await lib.createCourse("Calculus II");
  const lin = await lib.createCourse("Linear Algebra");
  const p1 = await lib.createPage(calc.id, "3.1 Integration by parts");
  const p2 = await lib.createPage(calc.id, "3.2 Trig substitution");
  return { s, lib, calc, lin, p1, p2 };
}

const titles = (lib: Library) => lib.courses().map((c) => `${c.name}: ${c.pages.map((p) => p.title).join(", ")}`);

describe("Library", () => {
  it("keeps courses, pages and their order across reloads", async () => {
    const { s, lib, lin, p2 } = await sample();
    await lib.moveCourse(lin.id, 0);
    await lib.movePage(p2.id, 0);
    const again = await load(s);
    expect(titles(again)).toEqual(["Linear Algebra: ", "Calculus II: 3.2 Trig substitution, 3.1 Integration by parts"]);
  });

  it("renames a pcnotes.json course list to vellum.json and keeps its order", async () => {
    const { s, lib, lin } = await sample();
    await lib.moveCourse(lin.id, 0);
    await s.move(ROOT, LEGACY_ROOT);
    const again = await load(s);
    expect(titles(again)).toEqual(["Linear Algebra: ", "Calculus II: 3.1 Integration by parts, 3.2 Trig substitution"]);
    expect(await s.read(LEGACY_ROOT)).toBeNull();
    expect(await s.read(ROOT)).not.toBeNull();
  });

  it("adopts an unlisted page file as a recovered page", async () => {
    const { s, calc } = await sample();
    await s.write(pageFile(calc.id, "orphan"), '{"version":2,"id":"orphan","strokes":[]}');
    const lib = await load(s);
    expect(lib.courses()[0]!.pages.map((p) => p.title)).toContain("Recovered page");
  });

  it("drops a listed page whose file is gone", async () => {
    const { s, calc, p1 } = await sample();
    s.files.delete(pageFile(calc.id, p1.id));
    const lib = await load(s);
    expect(lib.find(p1.id)).toBeNull();
    expect(JSON.parse(s.files.get(courseFile(calc.id))!.text).pages).toHaveLength(1);
  });

  it("adopts a course folder missing from vellum.json and drops a listed one that is gone", async () => {
    const { s, calc } = await sample();
    s.files.set(ROOT, { text: JSON.stringify({ version: 1, courses: ["gone", calc.id] }), mtime: 99 });
    const lib = await load(s);
    expect(lib.courses().map((c) => c.name).sort()).toEqual(["Calculus II", "Linear Algebra"]);
    expect(JSON.parse(s.files.get(ROOT)!.text).courses).not.toContain("gone");
  });

  it("keeps an unreadable course file in trash and rebuilds the course from its pages", async () => {
    const { s, calc } = await sample();
    s.files.set(courseFile(calc.id), { text: "{broken", mtime: 99 });
    const lib = await load(s);
    const trashed = [...s.files.entries()].find(([p]) => p.startsWith("trash/") && p.endsWith("-unreadable-course-" + calc.id + ".json"));
    expect(trashed?.[1].text).toBe("{broken");
    const c = lib.courses().find((x) => x.id === calc.id)!;
    expect(c.name).toBe("Recovered course");
    expect(c.pages).toHaveLength(2);
    expect(lib.notices).toHaveLength(1);
  });

  it("never loses a page when a move between courses is interrupted", async () => {
    for (const steps of [0, 1, 2]) {
      const { s, lib, lin, p1 } = await sample();
      s.crashAfter(steps);
      await lib.movePageTo(p1.id, lin.id).catch(() => undefined);
      s.recover();
      const again = await load(s);
      const where = again.courses().filter((c) => c.pages.some((p) => p.id === p1.id));
      expect(where).toHaveLength(1);
    }
  });

  it("adopts a page whose creation was interrupted", async () => {
    const { s, lib, calc } = await sample();
    s.crashAfter(1);
    await lib.createPage(calc.id, "3.3").catch(() => undefined);
    s.recover();
    const again = await load(s);
    expect(again.courses()[0]!.pages.map((p) => p.title)).toContain("Recovered page");
  });

  it("always has a page: deleting the last one makes My notes", async () => {
    const s = new MemoryStore();
    const lib = await load(s);
    const c = await lib.createCourse("Only");
    const p = await lib.createPage(c.id, "only page");
    await lib.deletePage(p.id);
    expect(lib.mostRecent()).toBeNull();
    const fresh = await lib.ensurePage();
    expect(lib.find(fresh.id)!.course.name).toBe("My notes");
    expect([...s.files.keys()].some((k) => k.startsWith("trash/"))).toBe(true);
  });

  it("resolves a page's path inside exclusive after a move, and to null after delete", async () => {
    const { lib, lin, p1 } = await sample();
    const moving = lib.movePageTo(p1.id, lin.id);
    const pathSeen = lib.exclusive(async () => lib.pagePath(p1.id));
    await moving;
    expect(await pathSeen).toBe(pageFile(lin.id, p1.id));
    await lib.deletePage(p1.id);
    expect(lib.pagePath(p1.id)).toBeNull();
  });

  it("leaves a course from a newer Vellum untouched and read-only", async () => {
    const { s, calc } = await sample();
    const text = JSON.stringify({ version: 9, name: "Future", pages: [] });
    s.files.set(courseFile(calc.id), { text, mtime: 99 });
    const lib = await load(s);
    expect(s.files.get(courseFile(calc.id))!.text).toBe(text);
    await expect(lib.renameCourse(calc.id, "x")).rejects.toThrow();
  });

  it("after a failed move, the model follows the files, so a save lands on the real file", async () => {
    const { s, lib, calc, lin, p1 } = await sample();
    s.failMoves = true;
    await expect(lib.movePageTo(p1.id, lin.id)).rejects.toThrow();
    expect(lib.pagePath(p1.id)).toBe(pageFile(calc.id, p1.id));
    const again = await load(s);
    expect(again.courses().filter((c) => c.pages.some((p) => p.id === p1.id)).map((c) => c.id)).toEqual([calc.id]);
  });

  it("splits a page id found in two courses, keeping both copies' ink", async () => {
    const { s, calc, lin, p1 } = await sample();
    const text = s.files.get(pageFile(calc.id, p1.id))!.text;
    await s.write(pageFile(lin.id, p1.id), text); // e.g. a course folder copied by hand
    const lib = await load(s);
    const ids = lib.courses().flatMap((c) => c.pages.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(lib.courses().flatMap((c) => c.pages.map((p) => p.title)).some((t) => t.endsWith(" (copy)"))).toBe(true);
    expect(lib.notices.length).toBeGreaterThan(0);
  });

  it("reads a course file that starts with a byte-order mark", async () => {
    const { s, calc } = await sample();
    const f = s.files.get(courseFile(calc.id))!;
    s.files.set(courseFile(calc.id), { text: "﻿" + f.text, mtime: f.mtime });
    const lib = await load(s);
    expect(lib.courses().find((c) => c.id === calc.id)!.name).toBe("Calculus II");
  });
});

describe("a note's files (images, PDFs)", () => {
  const bytes = (n: number) => new Uint8Array([n, n + 1, n + 2, 255]);
  it("stores bytes and reads them back", async () => {
    const s = new MemoryStore();
    await s.writeBytes("a/b.png", bytes(1));
    expect(await s.readBytes("a/b.png")).toEqual(bytes(1));
    expect(await s.readBytes("a/none.png")).toBeNull();
  });

  it("names a file by its content", async () => {
    const a = await assetName(bytes(1), "png");
    expect(a).toMatch(/^[0-9a-f]{16}\.png$/);
    expect(await assetName(bytes(1), "png")).toBe(a);
    expect(await assetName(bytes(2), "png")).not.toBe(a);
  });

  it("move, duplicate and delete carry a note's files along", async () => {
    const { s, lib, calc, lin, p1, p2 } = await sample();
    await s.writeBytes(assetPath(calc.id, p1.id, "x.png"), bytes(7));
    expect(lib.assetDirOf(p1.id)).toBe(`courses/${calc.id}/pages/${p1.id}.assets`);

    const copy = await lib.duplicatePage(p1.id);
    expect(await s.readBytes(assetPath(calc.id, copy.id, "x.png"))).toEqual(bytes(7));

    await lib.movePageTo(p1.id, lin.id);
    expect(await s.readBytes(assetPath(lin.id, p1.id, "x.png"))).toEqual(bytes(7));
    expect(await s.readBytes(assetPath(calc.id, p1.id, "x.png"))).toBeNull();

    await lib.deletePage(p1.id);
    expect(await s.readBytes(assetPath(lin.id, p1.id, "x.png"))).toBeNull();
    expect([...s.files.keys()].some((k) => k.startsWith("trash/") && k.endsWith("x.png"))).toBe(true);

    // Notes without files are fine too.
    await lib.duplicatePage(p2.id);
    await lib.movePageTo(p2.id, lin.id);
    await lib.deletePage(p2.id);
  });

  it("imports a note with its files: the files first, then the note, then the list", async () => {
    const { s, lib, calc } = await sample();
    const entry = await lib.importPage(calc.id, "Lecture 1", (id) => ({ id, size: "a4", sheets: 2, strokes: [], sheetSpecs: [{ h: 900 }, { h: 900 }] }), [{ name: "abc.pdf", data: bytes(9) }]);
    expect(entry.title).toBe("Lecture 1");
    expect(await s.readBytes(assetPath(calc.id, entry.id, "abc.pdf"))).toEqual(bytes(9));
    const again = await load(s);
    expect(titles(again)[0]).toBe("Calculus II: 3.1 Integration by parts, 3.2 Trig substitution, Lecture 1");
    const text = await s.read(pageFile(calc.id, entry.id));
    expect(JSON.parse(text!)).toMatchObject({ version: 4, id: entry.id, sheets: 2, sheetSpecs: [{ h: 900 }, { h: 900 }] });
  });
});

describe("a note's files left behind", () => {
  it("are found in another notebook and brought to the note on the next load", async () => {
    const { s, lib, calc, lin, p1 } = await sample();
    await lib.movePageTo(p1.id, lin.id);
    // A move that failed half way: the note went, its pictures stayed.
    await s.writeBytes(assetPath(calc.id, p1.id, "y.png"), new Uint8Array([4, 5]));
    const again = await load(s);
    expect(await s.readBytes(assetPath(lin.id, p1.id, "y.png"))).toEqual(new Uint8Array([4, 5]));
    expect(await s.readBytes(assetPath(calc.id, p1.id, "y.png"))).toBeNull();
    expect(again.assetDirOf(p1.id)).toBe(`courses/${lin.id}/pages/${p1.id}.assets`);
  });
});
