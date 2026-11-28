# The calculator's maths, run in Pyodide (a web worker). Lines arrive as recognised by the
# model, top to bottom, each with a kind and a SymPy expression; they run in order in one
# namespace, so a=2 on one line is known on the next. Each line gets an exact result and,
# when it differs, a numerical one (both as LaTeX), or an error.
import json
import re
import sympy as sp
from sympy.parsing.sympy_parser import (
    parse_expr,
    standard_transformations,
    implicit_multiplication_application,
    convert_xor,
)

# A name applied to something: y(t).
FUNC_CALL = re.compile(r"\b([A-Za-z]\w*)\(")
TRANSFORMS = standard_transformations + (implicit_multiplication_application, convert_xor)
DIGITS = 12
# Words that set what a symbol is ("assume x > 0", "n integer").
FLAGS = {
    "positive": "positive", "negative": "negative", "nonnegative": "nonnegative", "nonpositive": "nonpositive",
    "real": "real", "integer": "integer", "complex": "complex", "rational": "rational", "nonzero": "nonzero",
    "natural": "positive_integer",
}


def base_namespace():
    ns = {k: getattr(sp, k) for k in dir(sp) if not k.startswith("_")}
    ns.update({"e": sp.E, "E": sp.E, "i": sp.I, "I": sp.I, "pi": sp.pi, "oo": sp.oo, "inf": sp.oo, "ln": sp.log})
    # Single letters a model may use as plain unknowns must stay symbols, not SymPy names.
    for name in ["N", "S", "O", "Q", "C", "beta", "gamma", "zeta", "lambda_", "Lambda", "Ci", "Si"]:
        ns.pop(name, None)
    return ns


class Session:
    def __init__(self):
        self.ns = base_namespace()
        self.flags = {}

    def symbol(self, name):
        return sp.Symbol(name, **self.flags.get(name, {}))

    def parse(self, text, functions=()):
        local = dict(self.ns)
        for name in functions:
            if not callable(local.get(name)):
                local[name] = sp.Function(name)
        return parse_expr(text, local_dict=local, transformations=TRANSFORMS, evaluate=True)

    def assume(self, text):
        t = text.strip()
        # "integer(n)", "positive(x)", "real(x, y)"
        for word, flag in FLAGS.items():
            if t.startswith(word + "(") and t.endswith(")"):
                for name in [s.strip() for s in t[len(word) + 1 : -1].split(",") if s.strip()]:
                    self._flag(name, flag)
                return None
        rel = self.parse(t)
        if isinstance(rel, sp.core.relational.Relational):
            lhs, rhs = rel.lhs, rel.rhs
            if isinstance(lhs, sp.Symbol) and rhs == 0:
                flag = {">": "positive", ">=": "nonnegative", "<": "negative", "<=": "nonpositive", "!=": "nonzero"}.get(rel.rel_op)
                if flag:
                    self._flag(lhs.name, flag)
                    return None
        raise ValueError("Only simple assumptions are understood (x > 0, n integer, x real).")

    def _flag(self, name, flag):
        f = self.flags.setdefault(name, {})
        if flag == "positive_integer":
            f.update(positive=True, integer=True)
        else:
            f[flag] = True
        sym = self.symbol(name)
        old = self.ns.get(name)
        # Anything already defined in terms of the plain symbol now uses the assumed one.
        for k, v in list(self.ns.items()):
            if isinstance(v, sp.Basic) and old is not None and isinstance(old, sp.Symbol):
                self.ns[k] = v.subs(old, sym)
        self.ns[name] = sym

    def run(self, line):
        kind = line.get("kind")
        expr = (line.get("expr") or "").strip()
        if kind in (None, "text", "empty") or not expr:
            return {}
        if kind == "assume":
            self.assume(expr)
            return {"done": True}
        if kind == "define":
            name = line.get("name") or ""
            value = settle(self.parse(expr))
            self.ns[name] = value
            out = show(value) if not is_literal(expr) else {}
            return {**out, "done": True}
        if kind == "function":
            name = line.get("name") or ""
            params = [self.ns.get(p) if isinstance(self.ns.get(p), sp.Symbol) else self.symbol(p) for p in line.get("params") or []]
            body = self.parse(expr)
            self.ns[name] = sp.Lambda(tuple(params), body)
            return {"done": True}
        functions = list(line.get("functions") or [])
        # In a differential equation, a name applied to arguments is an unknown function: y(t).
        if "Derivative" in expr or "diff(" in expr:
            functions += [m for m in re.findall(FUNC_CALL, expr) if m not in self.ns or not callable(self.ns.get(m))]
        if kind == "solve":
            return self.solve(expr, line.get("for") or [], functions)
        return show(settle(self.parse(expr, functions)))

    def solve(self, expr, names, functions=()):
        eq = self.parse(expr, functions)
        if isinstance(eq, (list, tuple)):
            eqs = list(eq)
        else:
            eqs = [eq]
        eqs = [e if isinstance(e, sp.core.relational.Relational) else sp.Eq(e, 0) for e in eqs]
        # Differential equations.
        if any(e.has(sp.Derivative) for e in eqs):
            sol = sp.dsolve(eqs[0] if len(eqs) == 1 else eqs)
            sols = sol if isinstance(sol, list) else [sol]
            return {"exact": r" \quad ".join(sp.latex(s) for s in sols)}
        free = set().union(*(e.free_symbols for e in eqs))
        unknowns = [self.ns.get(n) if isinstance(self.ns.get(n), sp.Symbol) else self.symbol(n) for n in names] or sorted(free, key=lambda s: s.name)
        if not unknowns:
            ok = all(bool(sp.simplify(e.lhs - e.rhs) == 0) if isinstance(e, sp.Eq) else bool(e) for e in eqs)
            return {"exact": r"\text{true}" if ok else r"\text{false}"}
        # Inequalities in one unknown.
        if any(not isinstance(e, sp.Eq) for e in eqs):
            r = sp.reduce_inequalities(eqs, unknowns[0])
            return {"exact": sp.latex(r)}
        sols = sp.solve(eqs, unknowns, dict=True)
        if not sols:
            if len(eqs) == 1 and len(unknowns) == 1:
                s = sp.solveset(eqs[0], unknowns[0], domain=sp.S.Complexes)
                if s is not sp.S.EmptySet:
                    return {"exact": sp.latex(unknowns[0]) + r" \in " + sp.latex(s)}
            return {"exact": r"\text{no solution}"}
        exact, numeric = [], []
        for d in sols:
            exact.append(r",\ ".join(f"{sp.latex(k)} = {sp.latex(sp.simplify(v))}" for k, v in d.items()))
            if any(not v.free_symbols and not v.is_Integer and not v.is_Rational for v in d.values()):
                numeric.append(r",\ ".join(f"{sp.latex(k)} \\approx {sp.latex(sp.N(v, DIGITS))}" for k, v in d.items()))
        out = {"exact": r" \quad\text{or}\quad ".join(exact)}
        if numeric:
            out["numeric"] = r" \quad ".join(numeric)
        return out


def settle(v):
    if hasattr(v, "doit"):
        v = v.doit()
    if isinstance(v, sp.MatrixBase):
        return v.applyfunc(lambda x: sp.simplify(x))
    if isinstance(v, sp.Basic):
        try:
            return sp.simplify(v)
        except Exception:
            return v
    return v


def is_literal(text):
    t = text.replace(" ", "")
    try:
        float(t)
        return True
    except ValueError:
        return False


def show(v):
    if isinstance(v, bool):
        return {"exact": r"\text{true}" if v else r"\text{false}"}
    out = {"exact": sp.latex(v)}
    try:
        if isinstance(v, sp.MatrixBase):
            if not v.free_symbols and any(not x.is_Integer and not x.is_Rational for x in v):
                out["numeric"] = sp.latex(v.evalf(DIGITS))
        elif isinstance(v, sp.Basic) and not v.free_symbols and not (v.is_Integer or v.is_Rational and v.q == 1):
            n = sp.N(v, DIGITS)
            if n != v and sp.latex(n) != out["exact"]:
                out["numeric"] = sp.latex(n)
    except Exception:
        pass
    return out


def short(ex):
    if isinstance(ex, (SyntaxError, TypeError)) and "syntax" in str(ex).lower() or type(ex).__name__ == "TokenError":
        return "This line couldn't be read as maths."
    if isinstance(ex, ZeroDivisionError):
        return "Division by zero."
    if isinstance(ex, NotImplementedError):
        return "SymPy can't solve this one."
    msg = str(ex).strip().splitlines()[0] if str(ex).strip() else type(ex).__name__
    return msg[:160]


def solve_lines(lines_json):
    lines = json.loads(lines_json)
    s = Session()
    out = []
    for line in lines:
        try:
            out.append(s.run(line))
        except Exception as ex:
            out.append({"error": short(ex)})
    return json.dumps(out)
