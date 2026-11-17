import { describe, it, expect } from "vitest";
import { buildTools } from "../src/tools.ts";
import { TOOL_EXAMPLES } from "../src/app.ts";

describe("OpenAPI examples", () => {
  const tools = buildTools(new Proxy({}, { get: () => () => undefined }) as any);
  it("every tool has an example, and every example is accepted by that tool's own schema (so none can go stale)", () => {
    for (const t of tools) { expect(TOOL_EXAMPLES, t.name).toHaveProperty(t.name); const r = t.schema.safeParse(TOOL_EXAMPLES[t.name]); expect(r.success, `${t.name}: ${r.success ? "" : JSON.stringify(r.error.issues)}`).toBe(true); }
    for (const k of Object.keys(TOOL_EXAMPLES)) expect(tools.some((t) => t.name === k), `${k} is not a tool`).toBe(true);
  });
});
