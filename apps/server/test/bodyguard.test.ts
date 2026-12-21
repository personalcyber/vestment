import { describe, it, expect } from "vitest";
import { boot, setupOwner } from "./helpers.ts";
import { limitFor, longestArray, MAX_ARRAY, DEFAULT_MAX_BYTES } from "../src/bodyGuard.ts";

// zod 3 builds one issue object per failing array element, so a huge list exhausts memory before `.max()` can reject it
// (the zod advisory fixed in 4.6.6; we stay on zod 3). bodyGuard.ts caps request sizes and list lengths before any schema runs.
describe("request size guard", () => {
  it("measures the longest array at any depth, without recursion", () => {
    expect(longestArray({ a: [1, 2, 3], b: { c: [[1], [1, 2, 3, 4]] } })).toBe(4);
    expect(longestArray("x")).toBe(0);
    let deep: unknown = [1]; for (let i = 0; i < 50_000; i++) deep = { n: deep };
    expect(longestArray(deep)).toBe(1); // 50,000 levels deep must not overflow the stack
  });
  it("gives uploads and bundles their own caps and everything else the default", () => {
    expect(limitFor("/api/themes/abc/commands")).toBe(DEFAULT_MAX_BYTES);
    expect(limitFor("/mcp")).toBe(DEFAULT_MAX_BYTES);
    expect(limitFor("/api/assets")).toBeGreaterThan(25 * 1024 * 1024);
    expect(limitFor("/api/migrate/import")).toBeGreaterThan(1024 ** 3);
    expect(limitFor("/api/themes/abc/ai/chat")).toBeGreaterThan(18_000_000);
  });

  it("rejects a list with more than MAX_ARRAY items with 413 before any schema runs", async () => {
    const b = boot(); const { c } = await setupOwner(b);
    const t = await c.json("POST", "/api/themes", { name: "T" });
    const big = new Array(MAX_ARRAY + 1).fill(1);
    const r = await c.req("POST", `/api/themes/${t.id}/commands`, { commands: big });
    expect(r.status).toBe(413); expect((await r.json()).error).toMatch(/more than 20,000 items/);
    const nested = await c.req("POST", `/api/themes/${t.id}/commands`, { commands: [{ x: big }] });
    expect(nested.status).toBe(413);
  });
  it("still lets a normal request, a bad request and a list at the limit through to the route", async () => {
    const b = boot(); const { c } = await setupOwner(b);
    const t = await c.json("POST", "/api/themes", { name: "T" });
    expect((await c.req("POST", `/api/themes/${t.id}/commands`, { commands: new Array(MAX_ARRAY).fill(1) })).status).not.toBe(413); // the route's own max(100) answers it
    expect((await c.req("POST", `/api/themes/${t.id}/commands`, { commands: [] })).status).toBe(400);
    const bad = await b.app.request(`/api/themes/${t.id}/commands`, { method: "POST", headers: { "content-type": "application/json", cookie: c.cookie(), "x-gb-csrf": "1" }, body: "{nope" });
    expect(bad.status).toBeGreaterThanOrEqual(400); expect(bad.status).not.toBe(413);
  });
  it("rejects an oversize body by its declared length, and one that streams without a length", async () => {
    const b = boot(); const { c } = await setupOwner(b);
    const h = { "content-type": "application/json", cookie: c.cookie(), "x-gb-csrf": "1" };
    const declared = await b.app.request("/api/themes", { method: "POST", headers: { ...h, "content-length": String(DEFAULT_MAX_BYTES + 1) }, body: "{}" });
    expect(declared.status).toBe(413);
    const chunk = new Uint8Array(1024 * 1024).fill(32);
    const stream = new ReadableStream({ start(ctl) { for (let i = 0; i < 9; i++) ctl.enqueue(chunk); ctl.close(); } });
    const streamed = await b.app.request("/api/themes", { method: "POST", headers: h, body: stream, duplex: "half" } as RequestInit);
    expect(streamed.status).toBe(413);
  });
  it("applies to the MCP endpoint and to non-JSON uploads too", async () => {
    const b = boot(); const { c, apiToken } = await setupOwner(b);
    const mcp = await b.app.request("/mcp", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${apiToken}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { arguments: { list: new Array(MAX_ARRAY + 1).fill(0) } } }) });
    expect(mcp.status).toBe(413);
    const up = await b.app.request("/api/assets", { method: "POST", headers: { cookie: c.cookie(), "x-gb-csrf": "1", "content-type": "image/png", "content-length": String(31 * 1024 * 1024) }, body: new Uint8Array(8) });
    expect(up.status).toBe(413);
  });
});
