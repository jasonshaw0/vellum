// Runs SymPy (Pyodide) off the main thread. Loaded once; each message is one solve.
/// <reference lib="webworker" />
import solverSource from "./solver.py?raw";

type Py = { runPython(code: string): unknown; loadPackage(names: string[]): Promise<unknown>; globals: { get(name: string): (arg: string) => string } };

let ready: Promise<Py> | null = null;

function load(): Promise<Py> {
  ready ??= (async () => {
    const base = new URL("/pyodide/", self.location.origin).href;
    const mod = (await import(/* @vite-ignore */ `${base}pyodide.mjs`)) as { loadPyodide(o: { indexURL: string }): Promise<Py> };
    const py = await mod.loadPyodide({ indexURL: base });
    await py.loadPackage(["mpmath", "sympy"]);
    py.runPython(solverSource);
    // Warm up: the first parse and simplify are the slow ones.
    py.globals.get("solve_lines")(JSON.stringify([{ kind: "evaluate", expr: "simplify(sin(x)**2 + cos(x)**2)" }]));
    return py;
  })();
  return ready;
}

self.onmessage = async (e: MessageEvent<{ id: number; kind: "warm" } | { id: number; kind: "solve"; lines: string }>) => {
  const m = e.data;
  try {
    const py = await load();
    if (m.kind === "warm") return self.postMessage({ id: m.id, ok: true });
    const out = py.globals.get("solve_lines")(m.lines);
    self.postMessage({ id: m.id, ok: true, result: String(out) });
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
