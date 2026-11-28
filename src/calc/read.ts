// Reading handwritten lines: each line is sent to Gemini as its own image (through the Rust
// side, which holds the API key) and comes back as LaTeX plus a SymPy expression. Gemini
// only transcribes; SymPy does the maths (engine.ts).
import { invoke, isTauri } from "@tauri-apps/api/core";

export type LineKind = "define" | "function" | "assume" | "solve" | "evaluate" | "text";
const KINDS: readonly LineKind[] = ["define", "function", "assume", "solve", "evaluate", "text"];

/** One line as read: what is written (LaTeX) and what SymPy should do with it. */
export interface MathLine {
  kind: LineKind;
  latex: string;
  /** SymPy syntax (the right-hand side for a definition). */
  expr: string;
  name?: string;
  params?: string[];
  /** Unknowns to solve for. */
  for?: string[];
  /** Unknown functions (y in a differential equation). */
  functions?: string[];
}

export const PROMPT = `You read handwritten mathematics for a calculator. You get one image per line ("Line 1:", "Line 2:", ...), top to bottom, all from the same page; later lines may use names defined on earlier ones. Transcribe each line exactly as written: do not compute, simplify or correct anything.

Reply with JSON only: {"lines": [ ... ]}, exactly one entry per image, in order. Each entry has:
- "latex": what is written, as LaTeX.
- "kind": one of
  "define"   a name given a value (a = 2, v = 3t + 1, A = a matrix),
  "function" a function definition (f(x) = x^2 + 1),
  "assume"   an assumption (x > 0, n ∈ ℤ, "x real"),
  "solve"    an equation or inequality with unknowns to find, a system of equations, or a differential equation,
  "evaluate" an expression to work out (often ends with "=", or stands alone),
  "text"     words, a blank line, scribbles, or anything unreadable.
- "expr": the maths in SymPy (Python) syntax. Be explicit: * for every multiplication, ** for powers, sqrt(x), root(x, n), exp(x), log(x) (natural), log(x, b), sin/cos/tan/asin/acos/atan/sinh..., pi, E, I, oo, Abs(x), factorial(n), binomial(n, k), floor, ceiling.
  Integrals: Integral(f, (x, a, b)) or Integral(f, x). Derivatives: Derivative(f, x), Derivative(f, (x, 2)); f'(x) for a defined f is Derivative(f(x), x).
  Limits: Limit(f, x, a), one-sided Limit(f, x, a, '+'). Sums and products: Sum(f, (n, a, b)), Product(f, (n, a, b)); ∞ is oo.
  Matrices: Matrix([[1, 2], [3, 4]]); A^T is A.T, A^{-1} is A.inv(), det(A) is A.det(), A·B is A*B.
  For "define" and "function": only the right-hand side. For "evaluate": leave out a trailing "=". For "solve": Eq(lhs, rhs), a list [Eq(...), Eq(...)] for a system, or the inequality itself; a differential equation uses y(x) and Derivative(y(x), x). For "assume": x > 0, x >= 0, integer(n), real(x), positive(x).
- "name": for "define" and "function", the name being defined.
- "params": for "function", its parameter names, e.g. ["x"].
- "for": for "solve", the unknowns when clear, e.g. ["x"].
- "functions": names of unknown functions, e.g. ["y"] in a differential equation.

Read carefully: x vs ×, 1 vs l vs |, 0 vs O, 5 vs S, 2 vs z, t vs +, a small raised number (a power) vs a full-size digit, fraction bars, decimal points, the integral sign, dx, d/dx, and subscripts (x_1 is x_1).`;

/** Turns the model's reply into one MathLine per row (padding or trimming to fit). */
export function parseReply(text: string, count: number): MathLine[] {
  const body = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error("The handwriting reader sent back something unreadable.");
  }
  const raw = Array.isArray(data) ? data : (data as { lines?: unknown }).lines;
  if (!Array.isArray(raw)) throw new Error("The handwriting reader sent back something unreadable.");
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[A-Za-z_]\w*$/.test(x)) : undefined);
  const lines = raw.slice(0, count).map((v): MathLine => {
    const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
    const kind = KINDS.includes(o.kind as LineKind) ? (o.kind as LineKind) : "text";
    const name = str(o.name);
    return {
      kind,
      latex: str(o.latex),
      expr: str(o.expr),
      ...(name && /^[A-Za-z_]\w*$/.test(name) ? { name } : {}),
      ...(strs(o.params) ? { params: strs(o.params) } : {}),
      ...(strs(o.for) ? { for: strs(o.for) } : {}),
      ...(strs(o.functions) ? { functions: strs(o.functions) } : {}),
    };
  });
  while (lines.length < count) lines.push({ kind: "text", latex: "", expr: "" });
  return lines;
}

/** Plain-language reasons for what can go wrong on the way to Gemini. */
export function readError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (m === "no-key") return "Add a Gemini API key in Settings › Calculator to read handwriting.";
  if (m === "timeout") return "The handwriting reader took too long. Try again.";
  if (m.startsWith("network")) return "Couldn't reach Gemini. Check the connection.";
  if (/^40[13]/.test(m)) return "Gemini refused the API key. Check it in Settings › Calculator.";
  if (m.startsWith("429")) return "Gemini's rate limit was reached. Wait a moment and try again.";
  return m;
}

/** Reads row images (base64 PNG) into maths. Needs the desktop app (the key lives there). */
export async function readRows(pngs: string[]): Promise<MathLine[]> {
  if (!pngs.length) return [];
  if (!isTauri()) throw new Error("Reading handwriting needs the desktop app.");
  const text = await invoke<string>("calc_read", { prompt: PROMPT, rows: pngs.map((png) => ({ png })) });
  return parseReply(text, pngs.length);
}
