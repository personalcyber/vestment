import { describe, expect, it } from "vitest";
import { registry } from "../src/registry.ts";
import { describeFields } from "../src/introspect.ts";
import { fieldHint, fieldLabel } from "../../../apps/web/src/fieldLabels.ts";

describe("settings panel wording", () => {
  it("carries a schema's .describe() text into the field info", () => {
    const f = describeFields(registry.get("post-header")!.schema).find((x) => x.key === "dek");
    expect(f?.description).toMatch(/excerpt/i);
  });
  it("labels read as sentences and never as a bare internal key", () => {
    expect(fieldLabel("dek")).toBe("Show excerpt under title");
    expect(fieldLabel("showReadingTime")).toBe("Show reading time");
    expect(fieldLabel("buttonUrl")).toBe("Button link");
    expect(fieldLabel("url")).toBe("URL");
    expect(fieldLabel("applyIconPos")).toBe("Apply icon position");
  });
  it("every on/off setting in every section explains itself (schema text or a panel hint), except self-evident “show …” toggles", () => {
    const bare: string[] = [];
    for (const [type, d] of registry) for (const f of describeFields(d.schema)) if (f.kind === "boolean" && !/^show[A-Z]/.test(f.key) && !fieldHint(f.key, f.description)) bare.push(`${type}.${f.key}`);
    expect(bare).toEqual([]);
  });
});
