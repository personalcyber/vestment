import { describe, it, expect } from "vitest";
import { attention, connectionOf, type Overview } from "../../web/src/dashboard/overview.ts";

const sites = [{ id: "a", name: "Weekly" }, { id: "b", name: "Harbour" }, { id: "c", name: "Kiln" }];
const ov: Overview = { deploys: [], sites: [
  { siteId: "a", deployedAt: 1, connection: { ok: true, text: "Connected", at: 5 }, audit: null, speed: null, unpublished: { themeId: "t1", name: "Quire", at: 9 } },
  { siteId: "b", deployedAt: 1, connection: null, audit: { id: "x", at: 7, fix: 6, improve: 2 }, speed: null, unpublished: null },
  { siteId: "c", deployedAt: null, connection: { ok: false, text: "Admin API key rejected", at: 3 }, audit: { id: "y", at: 7, fix: 0, improve: 4 }, speed: null, unpublished: null },
] };

describe("dashboard attention list", () => {
  it("lists a failed connection first, then edits not deployed and audit problems", () => {
    const list = attention(sites, ov, () => true);
    expect(list.map((x) => x.kind)).toEqual(["connection", "deploy", "audit"]);
    expect(list[0]).toMatchObject({ level: "bad", siteId: "c" });
    expect(list[1]).toMatchObject({ themeId: "t1" });
    expect(list[2].title).toContain("6 problems");
  });
  it("leaves out sites the caller cannot act on, and an audit with nothing to fix", () => {
    expect(attention(sites, ov, (id) => id === "c").map((x) => x.kind)).toEqual(["connection"]);
    expect(attention([sites[2]], { ...ov, sites: [{ ...ov.sites[2], connection: null }] }, () => true)).toEqual([]);
  });
  it("prefers a test made in this session over the saved result", () => {
    expect(connectionOf(ov.sites[2], { ok: true, text: "Connected", at: 99 })).toMatchObject({ ok: true });
    expect(attention(sites, ov, () => true, { c: { ok: true, text: "Connected", at: 99 } }).some((x) => x.kind === "connection")).toBe(false);
    expect(connectionOf(ov.sites[2], "busy")).toMatchObject({ ok: false });
  });
});
