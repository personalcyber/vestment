import { describe, it, expect } from "vitest";
import { applyCommand, buildTheme, createTheme } from "@ghost-editor/core";
import { validateTheme } from "../src/validate.ts";
import { createServer } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";

const KEY = "64f0a1b2c3d4e5f600112233:" + "ab".repeat(32);
async function status(settings: { key: string; value: unknown }[]) {
  const srv = createServer((req, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(req.url?.includes("/settings/") ? { settings } : { site: { title: "T" } })); });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
  try {
    const app = createApp({ db: openDb(":memory:"), kek: randomBytes(32), dataDir: mkdtempSync(join(tmpdir(), "gb-don-")) }); let cookie = "";
    const api = async (method: string, path: string, body?: unknown) => { const h: Record<string, string> = cookie ? { cookie, "x-gb-csrf": "1" } : {}; if (body !== undefined) h["content-type"] = "application/json"; const r = await app.request(path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); const sc = r.headers.get("set-cookie"); if (sc) cookie = sc.split(";")[0]; return r; };
    await api("POST", "/api/auth/setup", { username: "owner", password: "correct horse battery" });
    const site = await (await api("POST", "/api/sites", { name: "Live", ghostUrl: `http://127.0.0.1:${(srv.address() as any).port}`, adminKey: KEY })).json() as any;
    return await (await api("GET", `/api/sites/${site.id}/donations-status`)).json();
  } finally { srv.close(); }
}

describe("donations status of the connected site", () => {
  it("reads Stripe and Tips and donations from Ghost's settings", async () => {
    expect(await status([{ key: "stripe_connect_account_id", value: "acct_1" }, { key: "donations_enabled", value: true }])).toEqual({ stripe: true, donations: true });
    expect(await status([{ key: "stripe_connect_account_id", value: null }, { key: "donations_enabled", value: false }])).toEqual({ stripe: false, donations: false });
  });
  it("says null, not off, when Ghost does not report a setting", async () => {
    expect(await status([{ key: "title", value: "x" }])).toEqual({ stripe: null, donations: null });
  });
});

describe("donation section variants pass gscan", () => {
  for (const settings of [{ style: "tidy" }, { style: "card", frequency: true, suggested: 1 }, { style: "card", suggested: 1, note: "n" }, { style: "bold", linkMode: "ghost", goalTarget: 10, goalRaised: 4 }, { style: "bold", suggested: 2, goalTarget: 10, background: "image" }]) {
    it(JSON.stringify(settings), async () => {
      const t = applyCommand(createTheme("D", "d"), { op: "addSection", page: "home", type: "donation", settings } as any);
      const r = await validateTheme(buildTheme(t).files); expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
    });
  }
});
