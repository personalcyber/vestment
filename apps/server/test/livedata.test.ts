import { describe, it, expect } from "vitest";
import { cleanHtml } from "../src/livedata.ts";
describe("cleanHtml", () => {
  it("strips active content but keeps normal markup", () => {
    const out = cleanHtml(`<p>ok</p><SCRIPT src=x></SCRIPT><iframe src="//e"></iframe><img src="a.png" onerror=alert(1)><a href="javascript:alert(1)">l</a><a href='data:text/html,x'>d</a><style>b{}</style><form action=x><input></form>`);
    expect(out).toContain("<p>ok</p>"); expect(out).toContain('src="a.png"');
    expect(out).not.toMatch(/script|iframe|onerror|javascript:|data:text|<style|<form/i);
  });
});
