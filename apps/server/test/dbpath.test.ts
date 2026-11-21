import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dbPath } from "../src/db.ts";

describe("database file name", () => {
  it("uses vestment.db in a fresh data folder", () => {
    const d = mkdtempSync(join(tmpdir(), "vdb-")); expect(dbPath(d)).toBe(join(d, "vestment.db"));
  });
  it("keeps ghostbuilder.db when it already exists", () => {
    const d = mkdtempSync(join(tmpdir(), "vdb-")); writeFileSync(join(d, "ghostbuilder.db"), ""); expect(dbPath(d)).toBe(join(d, "ghostbuilder.db"));
  });
});
