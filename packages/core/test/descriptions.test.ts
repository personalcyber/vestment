import { describe, it, expect } from "vitest";
import { registry } from "../src/index.ts";

describe("section descriptions", () => {
  it("every section has a plain-language description for Browse sections", () => {
    const missing = [...registry.values()].filter((d) => !d.description || d.description.length < 20).map((d) => d.type);
    expect(missing, "add a line for each in sections/descriptions.ts").toEqual([]);
  });
});
