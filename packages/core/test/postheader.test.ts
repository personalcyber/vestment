import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage, registry, Theme } from "../src/index.ts";
import { describeFields } from "../src/introspect.ts";

const header = (settings: object, page: any = "post") => {
  let t = createTheme("H", "h"); for (const s of [...(t.pages[page as "post"] as any[])]) t = applyCommand(t, { op: "removeSection", page, id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page, type: "post-header", settings } as any); const files = buildTheme(t, { preview: true }).files;
  return { html: renderPage(t, page, { files }), tpl: String(files.get(`${page}.hbs`)) };
};
describe("post header picture shape", () => {
  const PICTURE_LAYOUTS = ["classic", "image-top", "split", "split-left", "card", "tinted", "dark", "framed", "split-card"];
  const SHAPES = ["wide", "cinema", "standard", "square", "auto"];
  it.each(PICTURE_LAYOUTS)("%s applies the chosen shape for every option", (layout) => {
    for (const imageShape of SHAPES) { const { html, tpl } = header({ layout, imageShape }); expect(html, `${layout}/${imageShape}`).toContain(`gb-phs-${imageShape}`); if (layout === "split-card") expect(html).toContain(`gb-pho-${imageShape}`); expect(tpl).toContain("gb-hero-img"); }
  });
  it("no layout hard-codes its own picture ratio any more, and square and auto have rules", () => {
    const css = String(buildTheme(createTheme("H", "h"), { preview: true }).files.get("assets/css/screen.css"));
    expect(css).not.toMatch(/\.gb-phl-split(-left)? \.gb-hero-img\{aspect-ratio/); expect(css).toContain(".gb-phs-square{aspect-ratio:1/1}"); expect(css).toMatch(/\.gb-phs-auto\{aspect-ratio:auto/);
  });
});
describe("post header excerpt and side-by-side pictures", () => {
  it.each(["classic", "image-top", "split", "split-left", "cover", "cover-center", "card", "tinted", "dark", "magazine", "framed", "minimal", "split-card"])("%s shows the excerpt (own, or the first words) when asked", (layout) => {
    const on = header({ layout, dek: true }); expect(on.html, layout).toContain("gb-ph-dek"); expect(on.tpl).toContain("{{excerpt words"); expect(header({ layout }).html).not.toContain("gb-ph-dek");
  });
  it("side-by-side pictures fill their column at the chosen shape instead of forcing the column wider", () => {
    for (const layout of ["split", "split-left", "split-card"]) expect(header({ layout, imageShape: "cinema" }).html, layout).toContain("gb-pho-cinema");
    const css = String(buildTheme(createTheme("H", "h"), { preview: true }).files.get("assets/css/screen.css")); expect(css).toContain("padding-block-start:calc(100%/var(--gbr,1.7778))"); expect(css).not.toMatch(/\.gb-pho-cinema\{aspect-ratio/);
  });
});
describe("pictures inside post content", () => {
  it("are centred, with their captions, even when narrower than the column", () => {
    const css = String(buildTheme(createTheme("H", "h"), { preview: true }).files.get("assets/css/screen.css"));
    expect(css).toContain(".gb-prose figure>img,.gb-prose .kg-image{display:block;margin-inline:auto}"); expect(css).toContain(".gb-prose figcaption{text-align:center}");
    expect(css).toContain(".gb-prose iframe{max-width:100%}"); expect(css).toContain('.gb-prose .kg-embed-card iframe[width="200"][height="113"]{width:100%;height:auto;aspect-ratio:16/9}');
  });
});
describe("post header title size options", () => {
  it("are small, normal and large; an XL saved earlier becomes large", () => {
    const f = describeFields(registry.get("post-header")!.schema).find((x) => x.key === "titleSize")!; expect(f.options).toEqual(["small", "normal", "large"]); expect(f.value).toBe("normal");
    let t: any = createTheme("H", "h"); const raw = JSON.parse(JSON.stringify(t)); raw.pages.post = raw.pages.post.map((x: any) => (x.type === "post-header" ? { ...x, settings: { ...x.settings, titleSize: "xl" } } : x));
    expect(Theme.parse(raw).pages.post.find((x: any) => x.type === "post-header")!.settings.titleSize).toBe("large");
    expect(() => applyCommand(t, { op: "updateSection", id: t.pages.post.find((x: any) => x.type === "post-header").id, settings: { titleSize: "huge" } } as any)).toThrow();
  });
});
describe("post header title size", () => {
  it("every title rule scales with the size setting, so small < normal < large in every layout", () => {
    const css = String(buildTheme(createTheme("H", "h"), { preview: true }).files.get("assets/css/screen.css"));
    expect(css).toContain(".gb-pht-small{--phf:.8}.gb-pht-normal{--phf:1}.gb-pht-large{--phf:1.25}");
    const rules = [...css.matchAll(/(\.gb-(?:post-header|phl-[a-z-]+)[^{}]*\.gb-hero-title)\{([^}]*)\}/g)].filter((m) => /font-size/.test(m[2]));
    expect(rules.length).toBeGreaterThanOrEqual(3); for (const m of rules) expect(m[2], m[1]).toContain("var(--phf,1)");
  });
});
describe("tall embeds and videos in post content", () => {
  it("ship the portrait frame rules and the script that marks portrait media", () => {
    const f = buildTheme(createTheme("H", "h"), { preview: true }).files; const css = String(f.get("assets/css/screen.css")), js = String(f.get("assets/js/main.js"));
    expect(css).toContain("aspect-ratio:9/16"); expect(css).toContain(".gb-vid-portrait"); expect(css).toContain("blockquote.tiktok-embed");
    expect(js).toContain("gb-embed-portrait"); expect(js).toContain("gb-vid-portrait");
  });
});
describe("post header layouts", () => {
  it("every layout builds with the title, details and (except minimal) the picture", () => {
    for (const layout of ["classic", "image-top", "split", "split-left", "cover", "cover-center", "card", "tinted", "dark", "magazine", "framed", "minimal", "split-card"]) {
      const { html } = header({ layout }); expect(html, layout).toContain(`gb-phl-${layout}`); expect(html, layout).toContain("Welcome to the new site"); expect(html, layout).toContain("Alex Rivera");
      expect(/<img[^>]*(gb-hero-img|gb-bgm-img)/.test(html), layout).toBe(layout !== "minimal");
    }
  });
  it("order and structure: image-top puts the picture first; split is a grid; card overlaps; cover reuses the background-picture machinery", () => {
    const top = header({ layout: "image-top" }).tpl; expect(top.indexOf("gb-hero-img")).toBeLessThan(top.indexOf("gb-hero-title"));
    expect(header({ layout: "classic" }).tpl.indexOf("gb-hero-title")).toBeLessThan(header({ layout: "classic" }).tpl.indexOf("gb-hero-img"));
    expect(header({ layout: "split" }).html).toContain("gb-ph-grid"); expect(header({ layout: "card" }).html).toContain("gb-ph-cardbox");
    const c = header({ layout: "cover", overlay: 70, coverHeight: "full" }); expect(c.html).toContain("gb-bg-image gb-has-bgm"); expect(c.html).toContain("--gb-ov:0.7"); expect(c.html).toContain("gb-ph-ch-full"); expect(c.html).toContain("gb-bgm-shade"); expect(c.tpl).toContain("{{else}}gb-bg-brand");
  });
  it("picture shape and a switched-off picture are honoured; pages keep Ghost's own show-title check", () => {
    expect(header({ imageShape: "cinema" }).html).toContain("gb-phs-cinema"); expect(/<img[^>]*gb-hero-img/.test(header({ layout: "classic", showImage: false }).html)).toBe(false); expect(/<img[^>]*gb-bgm-img/.test(header({ layout: "cover", showImage: false }).html)).toBe(false);
    expect(header({ layout: "cover" }, "page").tpl).toContain("{{#if @page.show_title_and_feature_image}}");
  });
  it("title size, intro line and avatar byline work in any layout", () => {
    const h = header({ layout: "magazine", titleSize: "large", dek: true, byline: "avatar" }); expect(h.html).toContain("gb-pht-large"); expect(h.tpl).toContain("{{#if custom_excerpt}}"); expect(h.tpl).toContain("{{excerpt words"); expect(h.html).toContain("gb-ph-byline"); expect(h.html).toContain("gb-ph-av");
    const d = header({ layout: "dark" }).html; expect(d).toContain("gb-ph-dark"); expect(d).toMatch(/gb-ph-dark[^]*<img[^>]*gb-hero-img/);
    expect(header({ layout: "split-left" }).tpl.indexOf("gb-ph-media")).toBeLessThan(header({ layout: "split-left" }).tpl.indexOf("gb-ph-text"));
    expect(header({ layout: "cover-center" }).html).toContain("gb-bg-image gb-has-bgm"); expect(header({ layout: "framed" }).html).toContain("gb-ph-frame"); expect(header({}).tpl).not.toContain("custom_excerpt");
  });
});

describe("post header in page previews", () => {
  it("shows on page and custom templates in the preview", async () => {
    const { createFromTemplate, applyCommand, renderPage } = await import("../src/index.ts");
    const t = createFromTemplate("starter", "x", "x");
    expect(renderPage(t, "page")).toContain("gb-post-header");
    const r: any = applyCommand(t, { op: "addTemplate", name: "Menu" } as any);
    const t2 = r.theme ?? r; const k = Object.keys(t2.pages).find((x) => x.startsWith("custom-")) as `custom-${string}`;
    expect(renderPage(t2, k)).toContain("gb-post-header");
  });
});
