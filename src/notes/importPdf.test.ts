import { describe, expect, it } from "vitest";
import { readPage } from "../doc/serialize";
import { PAGE_WIDTH } from "../engine/constants";
import { PDF_MARGIN } from "../doc/pdfImport";
import { importPdf } from "./importPdf";
import { Library } from "./library";
import { MemoryStore } from "./memoryStore";
import { assetName, assetPath, pageFile } from "./paths";

const now = () => new Date(Date.UTC(2026, 10, 27, 9));
const pdf = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]);

async function setup() {
  const s = new MemoryStore();
  const lib = await Library.load(s, now);
  const c = await lib.createCourse("Signals");
  return { s, lib, c };
}

describe("importing a PDF", () => {
  it("makes a note titled from the file, with the PDF beside it and one sheet per page", async () => {
    const { s, lib, c } = await setup();
    const asked: string[] = [];
    const entry = await importPdf(lib, c.id, { name: "Week 4 - Sampling.pdf", data: pdf }, { size: "letter", pdf: { writeOutside: true, margin: "small" } }, async (_b, asset) => {
      asked.push(asset);
      return [
        { w: 595, h: 842 },
        { w: 960, h: 540 },
      ];
    });
    expect(entry.title).toBe("Week 4 - Sampling");
    const asset = await assetName(pdf, "pdf");
    expect(asked).toEqual([asset]);
    expect(await s.readBytes(assetPath(c.id, entry.id, asset))).toEqual(pdf);
    const read = readPage((await s.read(pageFile(c.id, entry.id)))!, entry.id);
    if (read.kind !== "ok") throw new Error(read.kind);
    expect(read.page.size).toBe("letter");
    expect(read.page.sheets).toBe(2);
    const [a, b] = read.page.sheetSpecs!;
    expect(a!.pdf).toMatchObject({ asset, page: 0, rect: { w: PAGE_WIDTH } });
    expect(a!.h - a!.pdf!.rect.h).toBeCloseTo(PDF_MARGIN.small, 3);
    expect(b!.pdf!.rect.w).toBeCloseTo(PAGE_WIDTH - PDF_MARGIN.small, 3);
  });

  it("gives infinite-paper users A4 sheets, and no margin when writing outside is off", async () => {
    const { s, lib, c } = await setup();
    const entry = await importPdf(lib, c.id, { name: "a.pdf", data: pdf }, { size: "infinite", pdf: { writeOutside: false, margin: "large" } }, async () => [{ w: 600, h: 800 }]);
    const read = readPage((await s.read(pageFile(c.id, entry.id)))!, entry.id);
    if (read.kind !== "ok") throw new Error(read.kind);
    expect(read.page.size).toBe("a4");
    expect(read.page.sheetSpecs![0]!.h).toBeCloseTo((PAGE_WIDTH * 800) / 600, 3);
  });

  it("refuses a PDF without pages and writes nothing", async () => {
    const { s, lib, c } = await setup();
    const before = s.files.size;
    await expect(importPdf(lib, c.id, { name: "e.pdf", data: pdf }, { size: "a4", pdf: { writeOutside: true, margin: "small" } }, async () => [])).rejects.toThrow(/no pages/);
    expect(s.files.size).toBe(before);
  });
});
