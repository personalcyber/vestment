/**
 * The calculator's formula reader. Plain arithmetic only: numbers, the input names a to f, + - * / ( ) and min, max, round, ceil, floor, abs.
 * It is a small recursive-descent parser, never eval. Its source text is the single definition used both at build time (run once through
 * `new Function`, for the result shown without JavaScript) and in the theme script (pasted into a normal function), so they cannot drift.
 * No regular expressions and no backslashes on purpose: it is embedded in a template literal in engine.ts.
 */
export const CALC_BODY = String.raw`
var s = String(expr == null ? "" : expr); if (s.length > 200) return null;
var i = 0, depth = 0, bad = false;
function ws() { while (i < s.length && s.charAt(i) === " ") i++; }
function isD(c) { return c >= "0" && c <= "9"; }
function isL(c) { return (c >= "a" && c <= "z") || (c >= "A" && c <= "Z"); }
function num() { var st = i; while (i < s.length && (isD(s.charAt(i)) || s.charAt(i) === ".")) i++; var t = s.slice(st, i); if (t === "" || t === "." || t.split(".").length > 2) { bad = true; return 0; } return parseFloat(t); }
function sum() { var v = term(); ws(); while (!bad && i < s.length && (s.charAt(i) === "+" || s.charAt(i) === "-")) { var op = s.charAt(i++); var r = term(); v = op === "+" ? v + r : v - r; ws(); } return v; }
function term() { var v = unary(); ws(); while (!bad && i < s.length && (s.charAt(i) === "*" || s.charAt(i) === "/")) { var op = s.charAt(i++); var r = unary(); if (op === "/") { if (r === 0) { bad = true; return 0; } v = v / r; } else v = v * r; ws(); } return v; }
function unary() { ws(); if (s.charAt(i) === "-") { i++; return -unary(); } if (s.charAt(i) === "+") { i++; return unary(); } return atom(); }
function atom() {
  ws(); var c = s.charAt(i);
  if (c === "(") { if (++depth > 20) { bad = true; return 0; } i++; var v = sum(); ws(); if (s.charAt(i) !== ")") { bad = true; return 0; } i++; depth--; return v; }
  if (isD(c) || c === ".") return num();
  if (isL(c)) {
    var st = i; while (i < s.length && isL(s.charAt(i))) i++; var name = s.slice(st, i).toLowerCase(); ws();
    if (s.charAt(i) === "(") {
      if (["min", "max", "round", "ceil", "floor", "abs"].indexOf(name) < 0 || ++depth > 20) { bad = true; return 0; }
      i++; var args = []; ws();
      if (s.charAt(i) !== ")") { args.push(sum()); ws(); while (!bad && s.charAt(i) === ",") { i++; args.push(sum()); ws(); } }
      if (s.charAt(i) !== ")" || !args.length) { bad = true; return 0; } i++; depth--;
      if (name === "min") return Math.min.apply(null, args); if (name === "max") return Math.max.apply(null, args);
      if (name === "round") return Math.round(args[0]); if (name === "ceil") return Math.ceil(args[0]); if (name === "floor") return Math.floor(args[0]); return Math.abs(args[0]);
    }
    if (name.length === 1 && vars && Object.prototype.hasOwnProperty.call(vars, name)) { var x = vars[name]; if (typeof x !== "number" || !isFinite(x)) { bad = true; return 0; } return x; }
    bad = true; return 0;
  }
  bad = true; return 0;
}
var out = sum(); ws(); if (bad || i < s.length || !isFinite(out)) return null; return out;
`;

let compiled: ((expr: string, vars: Record<string, number>) => number | null) | undefined;
/** Evaluate a calculator formula; null for anything that is not a finite number (unknown name, division by zero, bad syntax, too long or deep). */
export function evalFormula(expr: string, vars: Record<string, number>): number | null {
  compiled ??= new Function("expr", "vars", CALC_BODY) as unknown as typeof compiled;
  try { return compiled!(expr, vars); } catch { return null; }
}
