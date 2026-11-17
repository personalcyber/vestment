import { describe, expect, it } from "vitest";
import { adminJwt, staffAuth } from "../src/ghost.ts";

describe("staff access token", () => {
  const key = "6afc770a5698220001f961ef:" + "ab".repeat(32);
  it("an <id>:<secret> staff token is sent as a signed JWT, as Ghost requires", () => {
    const jwt = staffAuth(key); const [h, b] = jwt.split(".");
    expect(jwt.split(".")).toHaveLength(3); expect(jwt).not.toContain(":");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toMatchObject({ alg: "HS256", kid: "6afc770a5698220001f961ef" });
    expect(JSON.parse(Buffer.from(b, "base64url").toString()).aud).toBe("/admin/");
    expect(jwt.split(".")[2]).toBe(adminJwt(key, JSON.parse(Buffer.from(b, "base64url").toString()).iat).split(".")[2]);
  });
  it("anything else is passed through unchanged", () => {
    expect(staffAuth("staff-secret-token")).toBe("staff-secret-token");
  });
});

import { createServer } from "node:http";
import { ghost } from "../src/ghost.ts";

describe("endpoints Ghost reserves for staff users", () => {
  const ADMIN = "aaaaaaaaaaaaaaaaaaaaaaaa:" + "11".repeat(32), STAFF = "bbbbbbbbbbbbbbbbbbbbbbbb:" + "22".repeat(32);
  const kidOf = (auth: string) => JSON.parse(Buffer.from(auth.replace(/^Ghost /, "").split(".")[0], "base64url").toString()).kid;
  const serve = async () => {
    const seen: string[] = [];
    const srv = createServer((req, res) => {
      const kid = kidOf(String(req.headers.authorization)); seen.push(kid); res.setHeader("content-type", "application/json");
      if (kid.startsWith("a")) { res.statusCode = 403; res.end(JSON.stringify({ errors: [{ message: "API tokens do not have permission to access this endpoint" }] })); } else res.end("{}");
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r)); const url = `http://127.0.0.1:${(srv.address() as any).port}`;
    return { url, seen, close: () => srv.close() };
  };
  it("routes and redirects uploads retry as the staff user", async () => {
    const m = await serve();
    try {
      await ghost.uploadRoutes({ url: m.url, adminKey: ADMIN, staffToken: STAFF }, "routes: {}");
      await ghost.uploadRedirects({ url: m.url, adminKey: ADMIN, staffToken: STAFF }, "[]");
      expect(m.seen).toEqual(["aaaaaaaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbbbbbbb", "aaaaaaaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbbbbbbb"]);
    } finally { m.close(); }
  });
  it("without a staff token the error says what to do", async () => {
    const m = await serve();
    try { await expect(ghost.uploadRoutes({ url: m.url, adminKey: ADMIN }, "routes: {}")).rejects.toThrow(/staff access token/); } finally { m.close(); }
  });
});
