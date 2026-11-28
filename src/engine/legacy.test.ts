// Strokes already on disk have pen snapshots without `engine: 2`: they must keep drawing
// exactly as they did before the engine-2 work. The golden file pins today's output (and the
// pens it was made with, so later changes to the built-ins don't move it).
// Regenerate only on purpose: UPDATE_GOLDEN=1 npx vitest run src/engine/legacy.test.ts
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BUILTINS } from "../pens/builtins";
import type { PenPreset } from "../pens/types";
import { settle } from "../doc/erase";
import { buildStroke } from "./pipeline";
import { hairpin, line, wave } from "./testing/synth";
import type { RawSample } from "./types";

const FILE = fileURLToPath(new URL("./golden/legacy-golden.json", import.meta.url));
const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

const STROKES: Record<string, RawSample[]> = {
  wave: wave(400, { jitter: 1.5 }),
  line: line([0, 0], [200, 40], 120, { jitter: 2 }),
  hairpin: hairpin(200),
};

interface Golden {
  pens: PenPreset[];
  /** sha256 of each stroke's rounded output (the full output would be a megabyte). */
  out: Record<string, string>;
}

function pensNow(): PenPreset[] {
  return BUILTINS.flatMap((p) => [0, 0.5, 1].map((strength) => ({ ...structuredClone(p), id: `${p.id}@${strength}`, cleanup: { strength } })));
}

function run(pens: PenPreset[]): Golden["out"] {
  const out: Golden["out"] = {};
  for (const pen of pens) {
    for (const [name, raw] of Object.entries(STROKES)) {
      const g = buildStroke(raw, pen, { final: true });
      const s = settle({ id: "s", raw, pen, seed: 1 });
      const data = {
        points: g.points.map((q) => [r4(q.x), r4(q.y), r4(q.w), r4(q.p)]),
        settled: s.raw.map((q) => [r4(q.x), r4(q.y), r4(q.p)]),
      };
      out[`${pen.id}/${name}`] = createHash("sha256").update(JSON.stringify(data)).digest("hex").slice(0, 16);
    }
  }
  return out;
}

describe("strokes written before engine 2", () => {
  it("draw exactly as they always have", () => {
    if (process.env.UPDATE_GOLDEN) {
      const pens = pensNow();
      writeFileSync(FILE, JSON.stringify({ pens, out: run(pens) }, null, 1));
    }
    const golden = JSON.parse(readFileSync(FILE, "utf8")) as Golden;
    expect(golden.pens.length).toBeGreaterThan(0);
    expect(run(golden.pens)).toEqual(golden.out);
  });
});
