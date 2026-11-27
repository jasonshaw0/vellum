/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generate } from "../../scripts/tokens.mjs";
import { COLORS, INK_TOKENS, THEMES } from "./tokens";

describe("design tokens", () => {
  it("generated files match design/ds/tokens.json (run node scripts/tokens.mjs)", () => {
    const out = generate(readFileSync("design/ds/tokens.json", "utf8"));
    expect(readFileSync("src/styles/tokens.css", "utf8")).toBe(out.css);
    expect(readFileSync("src/styles/tokens.ts", "utf8")).toBe(out.ts);
  });

  it("resolves aliases and gives every ink a colour in both themes", () => {
    for (const th of THEMES) {
      expect(COLORS[th]["ink-oxblood"]).toBe(COLORS[th].oxblood);
      for (const ink of INK_TOKENS) {
        const v = ink === "highlight" ? COLORS[th].highlight : COLORS[th][`ink-${ink}` as keyof (typeof COLORS)["light"]];
        expect(v).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });
});
