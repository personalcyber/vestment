import { describe, it, expect } from "vitest";
import { cleanHtml } from "../src/livedata.ts";
describe("cleanHtml", () => {
  it("strips active content but keeps normal markup", () => {
    const out = cleanHtml(`<p>ok</p><SCRIPT src=x></SCRIPT><iframe src="//e"></iframe><img src="a.png" onerror=alert(1)><a href="javascript:alert(1)">l</a><a href='data:text/html,x'>d</a><style>b{}</style><form action=x><input></form>`);
    expect(out).toContain("<p>ok</p>"); expect(out).toContain('src="a.png"');
    expect(out).not.toMatch(/script|iframe|onerror|javascript:|data:text|<style|<form/i);
  });
});

describe("Ghost card stylesheet for the live-data preview", () => {
  it("is read from the site, cleaned, cached, and rendered in the preview head", async () => {
    const { ghostCardCss } = await import("../src/livedata.ts"); const { createTheme, renderPage } = await import("@ghost-editor/core");
    let calls = 0; const url = "https://cards-test-1.example";
    const fake = (async (u: string) => { calls++; expect(u).toBe(`${url}/public/cards.min.css`); return new Response('@import url(x.css);.kg-callout-card{padding:1rem}</style><b>', { headers: { "content-type": "text/css" } }); }) as unknown as typeof fetch;
    const css = await ghostCardCss(url, fake); expect(css).toContain(".kg-callout-card{padding:1rem}"); expect(css).not.toContain("@import"); expect(css).not.toContain("</style");
    await ghostCardCss(url, fake); expect(calls).toBe(1); // cached
    expect(await ghostCardCss("https://cards-test-2.example", (async () => new Response("nope", { status: 404 })) as unknown as typeof fetch)).toBe("");
    const html = renderPage(createTheme("T", "t"), "post", { assetBase: "/a/", data: { cardCss: css } });
    expect(html).toContain("<style data-ghost-cards>"); expect(html).toContain(".kg-callout-card{padding:1rem}");
  });
});
