import { describe, it, expect } from "vitest";
import { evalFormula } from "../src/calc.ts";

describe("formula parser", () => {
  const v = { a: 4, b: 3, c: 0 };
  it("follows precedence and parentheses", () => {
    expect(evalFormula("2 + 3 * 4", v)).toBe(14); expect(evalFormula("(2 + 3) * 4", v)).toBe(20); expect(evalFormula("a * b + 1", v)).toBe(13);
    expect(evalFormula("10 - 4 - 3", v)).toBe(3); expect(evalFormula("100 / 5 / 2", v)).toBe(10);
  });
  it("handles unary minus and decimals", () => { expect(evalFormula("-a + 10", v)).toBe(6); expect(evalFormula("2 * -3", v)).toBe(-6); expect(evalFormula("1.5 * 2", v)).toBe(3); expect(evalFormula(".5 + .25", v)).toBe(0.75); });
  it("has min, max, round, ceil, floor and abs", () => {
    expect(evalFormula("min(a, b)", v)).toBe(3); expect(evalFormula("max(a, b, 10)", v)).toBe(10); expect(evalFormula("round(2.5)", v)).toBe(3); expect(evalFormula("ceil(2.1)", v)).toBe(3); expect(evalFormula("floor(2.9)", v)).toBe(2); expect(evalFormula("abs(-7)", v)).toBe(7);
    expect(evalFormula("round(a / b * 100) / 100", v)).toBe(1.33);
  });
  it("gives null, never a throw, for division by zero, unknown names and non-numbers", () => {
    expect(evalFormula("a / c", v)).toBeNull(); expect(evalFormula("a / 0", v)).toBeNull(); expect(evalFormula("z + 1", v)).toBeNull(); expect(evalFormula("sqrt(4)", v)).toBeNull();
    expect(evalFormula("", v)).toBeNull(); expect(evalFormula("2 +", v)).toBeNull(); expect(evalFormula("(2", v)).toBeNull(); expect(evalFormula("2 3", v)).toBeNull(); expect(evalFormula("a b", v)).toBeNull();
  });
  it("refuses anything that is not arithmetic", () => {
    for (const bad of ["alert(1)", "a; b", "constructor", "__proto__", "this", "a.b", "1e3", "'x'", "a ** 2", "a % 2"]) expect(evalFormula(bad, v), bad).toBeNull();
  });
  it("bounds the work: a very long or deeply nested formula is refused", () => {
    expect(evalFormula("1+".repeat(150) + "1", v)).toBeNull(); expect(evalFormula("(".repeat(40) + "1" + ")".repeat(40), v)).toBeNull();
    expect(evalFormula("(".repeat(10) + "1" + ")".repeat(10), v)).toBe(1);
  });
});
