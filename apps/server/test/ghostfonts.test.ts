import { describe, it, expect } from "vitest";
import { ghostFont } from "../src/ghostfonts.ts";

describe("ghostFont", () => {
  it("maps the first family of a stack to Ghost's own font name", () => {
    expect(ghostFont('"inter", system-ui, sans-serif', "heading")).toBe("Inter");
    expect(ghostFont("Lora, serif", "body")).toBe("Lora");
  });
  it("returns empty when Ghost does not offer the font for that role", () => {
    expect(ghostFont("system-ui, sans-serif", "body")).toBe("");
    expect(ghostFont("Cardo, serif", "body")).toBe(""); // heading-only in Ghost
    expect(ghostFont("Cardo, serif", "heading")).toBe("Cardo");
  });
});
