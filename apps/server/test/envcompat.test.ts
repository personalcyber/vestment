import { describe, expect, it } from "vitest";

describe("legacy env names", () => {
  it("maps GHOSTBUILDER_* to VESTMENT_* without overriding", async () => {
    process.env.GHOSTBUILDER_ZZTEST = "old"; process.env.GHOSTBUILDER_ZZBOTH = "old"; process.env.VESTMENT_ZZBOTH = "new";
    await import("../src/envcompat.ts");
    expect(process.env.VESTMENT_ZZTEST).toBe("old");
    expect(process.env.VESTMENT_ZZBOTH).toBe("new");
  });
});
