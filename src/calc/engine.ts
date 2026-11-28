// The calculator's maths engine on the main thread's side: a worker running SymPy, started
// on first use (or warmed when the calculator opens). A solve that runs too long is
// stopped by restarting the worker.
import type { MathLine } from "./read";

export interface LineResult {
  /** The exact result (LaTeX). */
  exact?: string;
  /** A numerical value when it says more than the exact one (LaTeX). */
  numeric?: string;
  /** A definition or assumption that was taken in. */
  done?: boolean;
  error?: string;
}

const TIMEOUT_MS = 25_000;
let worker: Worker | null = null;
/** SymPy has loaded once (the first solve also waits for that). */
let loaded = false;
let nextId = 1;
const waiting = new Map<number, { resolve(v: string | undefined): void; reject(e: Error): void }>();

function start(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: string; error?: string }>) => {
    const p = waiting.get(e.data.id);
    if (!p) return;
    waiting.delete(e.data.id);
    if (e.data.ok) {
      loaded = true;
      p.resolve(e.data.result);
    }
    else p.reject(new Error(e.data.error ?? "The maths engine failed."));
  };
  w.onerror = (e) => {
    for (const p of waiting.values()) p.reject(new Error(e.message || "The maths engine failed to start."));
    waiting.clear();
    stop();
  };
  worker = w;
  return w;
}

function stop() {
  worker?.terminate();
  worker = null;
  loaded = false;
}

function ask(msg: { kind: "warm" } | { kind: "solve"; lines: string }, timeout: number): Promise<string | undefined> {
  const w = start();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      stop();
      reject(new Error("timeout"));
    }, timeout);
    waiting.set(id, {
      resolve: (v) => (clearTimeout(timer), resolve(v)),
      reject: (e) => (clearTimeout(timer), reject(e)),
    });
    w.postMessage({ id, ...msg });
  });
}

/** Starts loading SymPy in the background (the calculator calls this when it opens). */
export function warmEngine(): void {
  void ask({ kind: "warm" }, 120_000).catch(() => {});
}

/** Runs the lines in order (variables carry over) and returns one result per line. */
export async function solveLines(lines: MathLine[]): Promise<LineResult[]> {
  try {
    const out = await ask({ kind: "solve", lines: JSON.stringify(lines) }, loaded ? TIMEOUT_MS : TIMEOUT_MS + 90_000);
    return JSON.parse(out ?? "[]") as LineResult[];
  } catch (e) {
    const msg = e instanceof Error && e.message === "timeout" ? "This took too long to work out." : e instanceof Error ? e.message : String(e);
    return lines.map(() => ({ error: msg }));
  }
}
