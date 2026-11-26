import { describe, expect, it } from "vitest";
import { serializePage } from "../doc/serialize";
import type { Stroke } from "../doc/types";
import { BUILTINS } from "../pens/builtins";
import { Library } from "./library";
import { MemoryStore } from "./memoryStore";
import { PENS, ROOT } from "./paths";
import { readJsonFile, setupFolder, type LocalData } from "./setup";

const stroke = (id: string): Stroke => ({ id, raw: [{ x: 1, y: 2, p: 0.5, t: 0 }, { x: 3, y: 4, p: 0.5, t: 4 }], pen: BUILTINS[0]!, seed: 1 });
const dayPage = (id: string) => serializePage({ id, strokes: [stroke(id)] });

function local(data: Record<string, string>): LocalData & { data: Record<string, string> } {
  return { data, keys: () => Object.keys(data), get: (k) => data[k] ?? null };
}

describe("setupFolder", () => {
  it("imports day pages and pens, oldest first, leaving localStorage untouched", async () => {
    const data = { "pcnotes.page.2026-11-25": dayPage("a"), "pcnotes.page.2026-11-24": dayPage("b"), "pcnotes.pens": "[]" };
    const ls = local({ ...data });
    const s = new MemoryStore();
    await setupFolder(s, ls);
    expect(JSON.parse(s.files.get(ROOT)!.text).courses).toEqual(["imported"]);
    expect(s.files.has(PENS)).toBe(true);
    const lib = await Library.load(s);
    expect(lib.courses()[0]!.pages.map((p) => p.title)).toEqual(["2026-11-24", "2026-11-25"]);
    expect(ls.data).toEqual(data);
  });

  it("gives the same result when re-run after a crash", async () => {
    const ls = local({ "pcnotes.page.2026-11-25": dayPage("a"), "pcnotes.page.2026-11-24": dayPage("b") });
    const s = new MemoryStore();
    s.crashAfter(2);
    await setupFolder(s, ls).catch(() => undefined);
    expect(s.files.has(ROOT)).toBe(false);
    s.recover();
    await setupFolder(s, ls);
    const lib = await Library.load(s);
    expect(lib.courses()).toHaveLength(1);
    expect(lib.courses()[0]!.pages).toHaveLength(2);
  });

  it("starts with My notes and one page when there is nothing to import", async () => {
    const s = new MemoryStore();
    await setupFolder(s, local({}));
    const lib = await Library.load(s);
    expect(lib.courses().map((c) => [c.name, c.pages.length])).toEqual([["My notes", 1]]);
  });
});

describe("setupFolder never replaces files", () => {
  it("keeps ink written on an imported page when setup runs again", async () => {
    const ls = local({ "pcnotes.page.2026-11-25": dayPage("a") });
    const s = new MemoryStore();
    await setupFolder(s, ls);
    const path = "courses/imported/pages/day-2026-11-25.json";
    const newer = serializePage({ id: "day-2026-11-25", strokes: [stroke("a"), stroke("b")] });
    await s.write(path, newer);
    s.files.delete(ROOT); // the folder lost pcnotes.json, so it counts as new again
    await setupFolder(s, ls);
    expect(s.files.get(path)!.text).toBe(newer);
  });
});

describe("readJsonFile", () => {
  it("accepts pens.json, which is an array", async () => {
    const s = new MemoryStore();
    await s.write(PENS, "[]");
    expect(await readJsonFile(s, PENS, [])).toBe("[]");
  });

  it("moves an unreadable file to trash and returns null", async () => {
    const s = new MemoryStore();
    await s.write(PENS, "{bad");
    const notices: string[] = [];
    expect(await readJsonFile(s, PENS, notices)).toBeNull();
    expect([...s.files.keys()].some((k) => k.startsWith("trash/") && k.endsWith("-unreadable-pens.json"))).toBe(true);
    expect(s.files.has(PENS)).toBe(false);
    expect(notices).toHaveLength(1);
  });
});
