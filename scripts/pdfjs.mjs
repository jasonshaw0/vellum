// Puts the files pdf.js loads at run time where the app can reach them offline: character
// maps, the standard fonts, colour profiles and the image decoders, from the npm package
// into public/pdfjs/. Runs before `dev` and `build`; copies only what changed.
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "pdfjs-dist");
const out = join(root, "public", "pdfjs");
const DIRS = ["cmaps", "standard_fonts", "iccs", "wasm"];

if (!existsSync(src)) throw new Error("pdfjs: node_modules/pdfjs-dist missing (run npm install)");
for (const d of DIRS) {
  const from = join(src, d), to = join(out, d);
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from)) {
    const a = join(from, f), b = join(to, f);
    if (!statSync(a).isFile()) continue;
    if (!existsSync(b) || statSync(b).size !== statSync(a).size) copyFileSync(a, b);
  }
}
