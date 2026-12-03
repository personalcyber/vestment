import { describe, it, expect } from "vitest";
import { pinViewportUnits } from "../src/preview.ts";

describe("pinViewportUnits", () => {
  it("turns vh/svh/dvh into pixels for a window of the given height", () => {
    expect(pinViewportUnits("a{min-height:100vh;min-height:calc(100svh - 68px);max-height:45.5dvh}", 800))
      .toBe("a{min-height:calc(100*8px);min-height:calc(calc(100*8px) - 68px);max-height:calc(45.5*8px)}");
  });
  it("leaves vw and custom properties named *vh alone", () => {
    const css = "a{width:100vw;--gb-vh:1;block-size:var(--gb-vh)}";
    expect(pinViewportUnits(css, 800)).toBe(css);
  });
});
