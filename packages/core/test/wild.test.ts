import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const build = (type: string, settings: Record<string, unknown> = {}) => {
  let t: any = createFromTemplate("blank", "T", "t");
  t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any);
  const files = buildTheme(t, { preview: true }).files;
  return { tpl: String(files.get("home.hbs")), html: renderPage(t, "home", { files }) };
};

describe("wild sections", () => {
  it("typewriter headline carries its words, with the full phrase for screen readers", () => {
    const { tpl } = build("hero-typewriter", { words: "a\nb|c\nd" });
    expect(tpl).toContain('data-gb-type="a|b c|d"'); expect(tpl).toMatch(/gb-sr">We write about a, b c, d\./); expect(tpl).toContain('class="gb-tyh-word"');
  });
  it("flip cards link only when both label and address are given", () => {
    const { tpl } = build("flip-cards", { items: [{ title: "A", text: "x", linkLabel: "Go", link: "/go/" }, { title: "B", text: "y", linkLabel: "Orphan", link: "" }] });
    expect(tpl).toContain('href="/go/"'); expect(tpl).not.toContain("Orphan"); expect((tpl.match(/gb-flp-item/g) ?? []).length).toBe(2);
  });
  it("receipt adds the prices up, keeps the currency, or takes your own total", () => {
    expect(build("receipt", { items: "A | Free\nB | $5\nC | $3" }).tpl).toContain("<b>$8</b>");
    expect(build("receipt", { items: "A | €1.50\nB | €2.25" }).tpl).toContain("<b>€3.75</b>");
    expect(build("receipt", { items: "A | soon\nB | $3" }).tpl).not.toContain("gb-rcp-total");
    expect(build("receipt", { items: "A | $1", total: "Pay what you like" }).tpl).toContain("Pay what you like");
  });
  it("boarding pass shows route, details and a stub", () => {
    const { tpl } = build("boarding-pass", { fromCode: "AAA", toCode: "ZZZ" });
    expect(tpl).toContain("AAA"); expect(tpl).toContain("ZZZ"); expect(tpl).toContain("gb-bpa-stub"); expect((tpl.match(/<dt>/g) ?? []).length).toBe(4);
  });
  it("chat thread alternates sides and ends with typing dots unless switched off", () => {
    const on = build("chat-thread").tpl; expect(on).toContain("gb-cht-l"); expect(on).toContain("gb-cht-r"); expect(on).toContain("gb-cht-typing"); expect(on).toContain("data-gb-seq");
    expect(build("chat-thread", { showTyping: false }).tpl).not.toContain("gb-cht-typing");
  });
  it("rings carry their value for the stylesheet and for screen readers", () => {
    const { tpl } = build("ring-gauges", { items: [{ value: 64, label: "Done", text: "" }], unit: "%" });
    expect(tpl).toContain('style="--p:64"'); expect(tpl).toContain('data-gb-ring="64"'); expect(tpl).toContain('aria-label="64% Done"');
  });
  it("expanding panels open the one you choose", () => {
    const { tpl } = build("expanding-panels", { open: 2 });
    expect(tpl.match(/gb-exp-start/g)?.length).toBe(1); expect(tpl).toMatch(/<li class="gb-exp-p gb-exp-start"[^>]*><div class="gb-exp-c"><h3 class="gb-exp-t">Listen/);
  });
  it("scroll-reveal text splits into words and colours the starred ones", () => {
    const { tpl } = build("scroll-reveal-text", { text: "one *two three* four" });
    expect((tpl.match(/class="gb-srv-w[ "]/g) ?? []).length).toBe(4); expect((tpl.match(/gb-srv-a/g) ?? []).length).toBe(2); expect(tpl).toContain("data-gb-reveal");
  });
  it("terminal types lines that start with the prompt and prints the rest", () => {
    const { tpl } = build("terminal", { prompt: ">", lines: "> go\nfine\n$ not a command" });
    expect((tpl.match(/gb-trm-cmd/g) ?? []).length).toBe(1); expect((tpl.match(/gb-trm-out/g) ?? []).length).toBe(2);
  });
  it("film strip numbers its frames from Ghost's @number", () => {
    const { tpl, html } = build("film-strip"); expect(tpl).toContain("{{@number}}A"); expect(html).toContain("▶ 1A"); expect(html).toContain("▶ 2A");
  });
});
