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
