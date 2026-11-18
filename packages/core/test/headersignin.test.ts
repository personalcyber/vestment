import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme } from "../src/index.ts";

const header = (settings: Record<string, unknown>) => {
  let t: any = createFromTemplate("starter", "x", "x");
  t = applyCommand(t, { op: "updateSection", id: t.header.id, settings } as any);
  return String(buildTheme(t).files.get("default.hbs"));
};

describe("header sign in", () => {
  it("is a plain link in the menu font by default", () => {
    const h = header({ showSignIn: true });
    expect(h).toContain('class="gb-signin"'); expect(h).not.toContain("gb-signin-btn");
  });
  it("can be a button styled like Subscribe, with its own label", () => {
    const h = header({ showSignIn: true, signInStyle: "button", signInLabel: "Log in", subscribeStyle: "outline" });
    expect(h).toMatch(/class="gb-signin-btn gb-btn gb-btn-ghost"[^>]*data-portal="signin"[^>]*>Log in</);
    expect(h).toContain('data-portal="account"');
  });
});
