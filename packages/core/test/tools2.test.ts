import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage, getDef } from "../src/index.ts";

const add = (type: string, settings: Record<string, unknown> = {}) => applyCommand(createTheme("T", "t"), { op: "addSection", page: "home", type, settings });
const live = (t: ReturnType<typeof add>) => buildTheme(t).files.get("home.hbs") as string;
const js = (t: ReturnType<typeof add>) => buildTheme(t).files.get("assets/js/main.js") as string;
const css = (t: ReturnType<typeof add>) => buildTheme(t).files.get("assets/css/screen.css") as string;

describe("package builder", () => {
  const items = [{ label: "Planning call", note: "An hour", price: 150, checked: true, required: true }, { label: "Photos", note: "", price: 400, checked: false, required: false }, { label: "Album", note: "", price: 90.5, checked: true, required: false }];
  it("shows the total and summary for the starting choices without JavaScript", () => {
    const html = live(add("package-builder", { items, prefix: "$", decimals: 0 }));
    expect(html).toContain("data-gb-pkg"); expect(html).toMatch(/gb-pkg-tv">\$241</); // 150 + 90.5, rounded for display
    expect(html).toMatch(/data-price="400"/); expect(html).toContain('aria-live="polite"'); expect(html.match(/<input[^>]*type="checkbox"/g)?.length).toBe(3);
  });
  it("locks a required item on", () => { expect(live(add("package-builder", { items }))).toMatch(/<input[^>]*disabled[^>]*checked|<input[^>]*checked[^>]*disabled/); });
  it("carries the script, the copy strings and a mailto hand-off hook", () => {
    const t = add("package-builder", { items, buttonUrl: "mailto:hi@example.com" }); expect(js(t)).toContain("data-gb-pkg"); expect(live(t)).toContain("data-gb-quote"); expect(live(t)).toContain('data-copied="Copied"');
  });
  it("escapes what it prints", () => { const html = live(add("package-builder", { title: "<img src=x onerror=alert(1)>", items: [{ ...items[0], label: "<b>x</b>" }] })); expect(html).not.toContain("<img src=x"); expect(html).not.toContain("<b>x</b>"); });
});

describe("study deck", () => {
  const cards = [{ front: "Bonjour", back: "Hello" }, { front: "Merci", back: "Thank you" }];
  it("lists every card as a question and answer without JavaScript", () => {
    const html = live(add("study-deck", { cards })); for (const s of ["Bonjour", "Hello", "Merci", "Thank you", "data-gb-deck"]) expect(html).toContain(s);
    expect(html).not.toMatch(/gb-sd-list[^>]*hidden/);
  });
  it("ships the deck script and its translatable strings with placeholders", () => {
    const t = add("study-deck", { cards }); expect(js(t)).toContain("data-gb-deck"); const html = live(t);
    expect(html).toContain('data-s-card="Card &#123;n&#125; of &#123;total&#125;"'); expect(html).toContain('data-s-done="Done! &#123;total&#125; cards, &#123;again&#125; needed another look."'); // braces are written as entities so Handlebars never reads them; the browser decodes them expect(html).toContain("Got it");
  });
  it("escapes card text", () => { expect(live(add("study-deck", { cards: [{ front: "<script>x</script>", back: "<b>y</b>" }] }))).not.toMatch(/<script>x|<b>y/); });
});

describe("surprise me", () => {
  it("renders a pool of posts from Ghost and a button that falls back to a normal link", () => {
    const html = live(add("surprise-me", { tag: "news", limit: 20, fallbackUrl: "/blog/" }));
    expect(html).toContain("data-gb-surprise"); expect(html).toContain('href="/blog/"'); expect(html).toMatch(/\{\{#get "posts" limit="20" filter="tag:news"\}\}/); expect(html).toContain('<a href="{{url}}">{{title}}</a>');
    expect(html).toContain("<details");
  });
  it("ships the picker script that avoids the page you are on", () => { const t = add("surprise-me"); expect(js(t)).toContain("data-gb-surprise"); });
  it("works in the preview", () => { expect(renderPage(add("surprise-me"), "home", { assetBase: "/a/" })).toContain("data-gb-surprise"); });
});

describe("registry", () => { it("knows the three sections, each with a description", () => { for (const t of ["package-builder", "study-deck", "surprise-me"]) expect(getDef(t).description, t).toBeTruthy(); }); });

describe("polish", () => {
  it("marks always-included items with a chip instead of leaving them looking like a normal choice", () => {
    const html = live(add("package-builder", { items: [{ label: "Call", note: "", price: 100, checked: true, required: true }] })); expect(html).toContain("gb-pkg-inc"); expect(html).toContain(">Included<");
  });
  it("gives the surprise button a sparkles icon by default and lets it be changed or removed", () => {
    expect(live(add("surprise-me"))).toContain("gb-has-ico"); expect(live(add("surprise-me", { buttonIcon: "" }))).not.toContain("gb-has-ico");
  });
  it("the deck script shows a flip hint on every card face", () => { expect(js(add("study-deck"))).toContain("gb-sd-hint"); });
});

describe("review fixes", () => {
  it("builds the surprise pool from whole posts so Ghost's url helper works, and hides an empty pool", () => {
    const html = live(add("surprise-me", { limit: 50 })); expect(html).not.toContain("fields="); expect(html).toMatch(/\{\{#if posts\}\}.*<details/s);
    expect(() => getDef("surprise-me").schema.parse({ limit: 51 })).toThrow();
  });
});
