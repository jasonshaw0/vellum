import { describe, expect, it } from "vitest";
import { readPage } from "../doc/serialize";
import { BUILTINS } from "../pens/builtins";
import { Library } from "./library";
import { MemoryStore } from "./memoryStore";
import { PageSession } from "./pageSession";
import { pageFile } from "./paths";

async function setup() {
  const s = new MemoryStore();
  const lib = await Library.load(s);
  const a = await lib.createCourse("A");
  const b = await lib.createCourse("B");
  const p = await lib.createPage(a.id, "p");
  return { s, lib, a, b, p };
}

const addStroke = (session: PageSession) => {
  session.doc.add({ id: crypto.randomUUID(), raw: [{ x: 1, y: 1, p: 0.5, t: 0 }, { x: 5, y: 5, p: 0.5, t: 4 }], pen: BUILTINS[0]!, seed: 1 });
  session.changed();
};

describe("PageSession", () => {
  it("moves an unreadable page to trash and opens it empty", async () => {
    const { s, lib, a, p } = await setup();
    s.files.set(pageFile(a.id, p.id), { text: "{garbage", mtime: 50 });
    const session = await PageSession.open(lib, s, p.id, () => {});
    expect(session.doc.strokes).toHaveLength(0);
    expect([...s.files.entries()].some(([k, f]) => k.startsWith("trash/") && f.text === "{garbage")).toBe(true);
    expect(lib.notices.length).toBeGreaterThan(0);
  });

  it("saves to the page's new course after a move", async () => {
    const { s, lib, b, p } = await setup();
    const session = await PageSession.open(lib, s, p.id, () => {});
    await lib.movePageTo(p.id, b.id);
    addStroke(session);
    expect(await session.flush()).toBe(true);
    const r = readPage(s.files.get(pageFile(b.id, p.id))!.text, p.id);
    expect(r.kind === "ok" && r.page.strokes.length).toBe(1);
    expect([...s.files.keys()].filter((k) => k.endsWith(`/${p.id}.json`) && !k.startsWith("trash/"))).toHaveLength(1);
  });

  it("does not write a deleted page back", async () => {
    const { s, lib, a, p } = await setup();
    const session = await PageSession.open(lib, s, p.id, () => {});
    await lib.deletePage(p.id);
    addStroke(session);
    expect(await session.flush()).toBe(true);
    expect(s.files.has(pageFile(a.id, p.id))).toBe(false);
  });

  it("reports a failed save and its reason", async () => {
    const { s, lib, p } = await setup();
    const errors: (string | null)[] = [];
    const session = await PageSession.open(lib, s, p.id, (e) => errors.push(e));
    s.failWrites = true;
    addStroke(session);
    expect(await session.flush()).toBe(false);
    expect(errors).toEqual(["disk is full"]);
    session.dispose();
  });
});
