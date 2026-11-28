// Puts the calculator's maths engine where the app can load it offline: Pyodide's core
// files (from the npm package) and the SymPy and mpmath wheels (downloaded once from the
// Pyodide CDN and checked against the lock file's hashes) go into public/pyodide/.
// Runs before `dev` and `build`; does nothing when everything is already there.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "pyodide");
const out = join(root, "public", "pyodide");
const CORE = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
const PACKAGES = ["sympy", "mpmath"];

mkdirSync(out, { recursive: true });
for (const f of CORE) {
  const from = join(src, f), to = join(out, f);
  if (!existsSync(from)) throw new Error(`pyodide: ${f} missing from node_modules/pyodide (run npm install)`);
  if (!existsSync(to) || readFileSync(to).length !== readFileSync(from).length) copyFileSync(from, to);
}

const version = JSON.parse(readFileSync(join(src, "package.json"), "utf8")).version;
const lock = JSON.parse(readFileSync(join(src, "pyodide-lock.json"), "utf8"));
const sha = (b) => createHash("sha256").update(b).digest("hex");

for (const name of PACKAGES) {
  const p = lock.packages[name];
  const to = join(out, p.file_name);
  if (existsSync(to) && sha(readFileSync(to)) === p.sha256) continue;
  const url = `https://cdn.jsdelivr.net/pyodide/v${version}/full/${p.file_name}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`pyodide: ${url} -> ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha(buf) !== p.sha256) throw new Error(`pyodide: ${p.file_name} does not match the lock file's hash`);
  writeFileSync(to, buf);
  console.log(`pyodide: fetched ${p.file_name}`);
}
