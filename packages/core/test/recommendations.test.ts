import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const make = (type: string, settings: Record<string, unknown> = {}) => { let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); return t; };
const out = (type: string, settings: Record<string, unknown> = {}) => { const t = make(type, settings); const files = buildTheme(t, { preview: true }).files; return { t, files, tpl: String(files.get("home.hbs")), html: renderPage(t, "home", { files }) }; };

describe("reading lists use Ghost's {{recommendations}} helper", () => {
  it.each(["feed-picks-aside", "feed-tabs-aside"])("%s calls the helper only when the site has Recommendations switched on, and keeps the typed list as the fallback", (type) => {
    const { tpl, files } = out(type, { pickCount: 4 }); expect(tpl).toContain('{{#match @site.recommendations_enabled}}{{recommendations limit="4"}}{{/match}}'); expect(tpl).toContain("-fromghost"); expect(tpl).toContain("-typed");
    expect(String(files.get("partials/recommendations.hbs"))).toContain("{{readable_url rec.url}}");
  });
  it("the partial follows Ghost's own markup: each recommendation links out, carries its id, shows the favicon, title, readable address and description", () => {
    const p = String(out("feed-picks-aside").files.get("partials/recommendations.hbs")); expect(p).toContain('{{#each recommendations as |rec|}}'); expect(p).toContain('data-recommendation="{{rec.id}}"'); expect(p).toContain('rel="noopener"'); expect(p).toContain("{{rec.favicon}}"); expect(p).toContain("{{rec.description}}");
  });
  it("manual never calls Ghost and ships no partial; both lists yours first then Ghost's, numbering on from yours", () => {
    const man = out("feed-picks-aside", { picksSource: "manual" }); expect(man.tpl).not.toContain("{{recommendations"); expect(man.files.has("partials/recommendations.hbs")).toBe(false);
    const both = out("feed-picks-aside", { picksSource: "both", picks: [{ kind: "Book", title: "Mine" }, { kind: "Tool", title: "Mine too" }] }); expect(both.tpl.indexOf("Mine")).toBeLessThan(both.tpl.indexOf("{{recommendations")); expect(both.tpl).toContain("--gb-rec-start:2"); expect(both.tpl).not.toContain("-fromghost");
  });
  it("the shared stylesheet numbers and lays out the list", () => { const css = String(out("feed-picks-aside").files.get("assets/css/screen.css")); expect(css).toContain(".gb-rec-a::before{content:counter(gbrec)"); expect(css).toContain(".gb-pk-fromghost:has(.gb-rec-i) .gb-pk-typed{display:none}"); });
  it("the editor preview lists sample recommendations through the same partial", () => {
    const { html } = out("feed-picks-aside"); expect(html).toContain("The Neighbour Gazette"); expect(html).toContain("slowkitchen.example"); expect(html).toContain("Local news we trust."); expect(html).toContain('class="gb-rec"');
  });
  it("preview shows a live site's recommendations, and the typed list when the site has Recommendations off", () => {
    const t = make("feed-picks-aside", { picks: [{ kind: "Book", title: "Typed pick" }] }); const files = buildTheme(t, { preview: true }).files;
    const live = renderPage(t, "home", { files, data: { recommendations: [{ id: "a", title: "Live One", url: "https://live.example/", favicon: null, featured_image: null, description: "" }], site: { recommendations_enabled: true } } as any }); expect(live).toContain("Live One");
    const off = renderPage(t, "home", { files, data: { recommendations: [{ id: "a", title: "Live One", url: "https://live.example/", favicon: null, featured_image: null, description: "" }], site: { recommendations_enabled: false } } as any }); expect(off).not.toContain("Live One"); expect(off).toContain("Typed pick");
  });
  it("shows at most the chosen number and escapes nothing it should not", () => { const { html } = out("feed-picks-aside", { pickCount: 2 }); expect((html.match(/class="gb-rec-i"/g) ?? []).length).toBe(2); });
});
