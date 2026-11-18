import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme } from "../src/index.ts";

const build = (type: string, settings: Record<string, unknown> = {}) => {
  let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any);
  const files = buildTheme(t, { preview: true }).files; return { tpl: String(files.get("home.hbs")), css: String(files.get("assets/css/screen.css")), js: String(files.get("assets/js/main.js")) };
};
const TYPES = ["photo-deck", "story-circles", "vinyl-player", "contact-sheet", "image-scrubber"];

describe("media sections", () => {
  it.each(TYPES)("%s renders something useful with no pictures chosen yet", (type) => { const { tpl } = build(type); expect(tpl).toContain(type === "vinyl-player" ? "gb-vnl-label" : "-ph"); expect(tpl).not.toContain('<img src=""'); });
  it("photo deck has a pile, both buttons with your words, and the script that runs it", () => {
    const { tpl, js } = build("photo-deck", { nextLabel: "Flip", prevLabel: "Undo", ratio: "portrait", cardStyle: "plain" });
    expect(tpl).toContain("data-gb-deck"); expect(tpl).toContain(">Flip<"); expect(tpl).toContain(">Undo<"); expect(tpl).toContain("gb-pdk-portrait gb-pdk-f-plain"); expect((tpl.match(/gb-pdk-card"/g) ?? []).length).toBe(5); expect(js).toContain("data-gb-deck");
  });
  it("a deck needs at least two photos", () => { expect(() => build("photo-deck", { items: [{ image: "", caption: "x" }] })).toThrow(); });
  it("story circles carry each story's slides, the viewer's words and the slide time, and link to the first picture without scripts", () => {
    const { tpl, js } = build("story-circles", { seconds: 9, stories: [{ label: "A", cover: "", slides: [{ image: "https://x.test/1.jpg", caption: "One" }, { image: "", caption: "Two" }] }] });
    expect(tpl).toContain('data-sec="9"'); expect(tpl).toContain('data-t-close="Close"'); expect((tpl.match(/<li data-src=/g) ?? []).length).toBe(2); expect(tpl).toContain('href="https://x.test/1.jpg"'); expect(js).toContain("data-gb-stories"); expect(js).toContain("showModal");
  });
  it("vinyl player only plays https audio, and says what is missing otherwise", () => {
    expect(build("vinyl-player", { src: "https://x.test/a.mp3" }).tpl).toContain('<audio class="gb-vnl-au" controls preload="none" src="https://x.test/a.mp3">'); expect(build("vinyl-player", { src: "javascript:alert(1)" }).tpl).not.toContain("<audio");
    expect(build("vinyl-player", { src: "javascript:alert(1)" }).tpl).toContain("Paste an audio file link"); expect(build("vinyl-player", { vinyl: "clear" }).tpl).toContain("gb-vnl-clear");
  });
  it("contact sheet gives every frame a lightbox that works without scripts, and circles only the picks", () => {
    const { tpl } = build("contact-sheet", { items: [{ image: "", caption: "A", pick: true }, { image: "", caption: "B" }], film: "TRI-X" });
    expect((tpl.match(/class="gb-csh-lb"/g) ?? []).length).toBe(2); expect((tpl.match(/<svg class="gb-csh-pen"/g) ?? []).length).toBe(1); expect(tpl).toMatch(/href="#gb-csh-[^"]+-1"/); expect(tpl).toContain("TRI-X");
  });
  it("two contact sheets on a page keep their lightbox targets apart", () => {
    let t: any = createFromTemplate("blank", "T", "t"); for (let i = 0; i < 2; i++) t = applyCommand(t, { op: "addSection", page: "home", type: "contact-sheet", settings: {} } as any);
    const ids = [...String(buildTheme(t, { preview: true }).files.get("home.hbs")).matchAll(/id="(gb-csh-[^"]+-1)"/g)].map((m) => m[1]); expect(ids.length).toBe(2); expect(new Set(ids).size).toBe(2);
  });
  it("scrubber's slider spans the frames, wraps when asked and can spin on view", () => {
    const { tpl } = build("image-scrubber", { loop: true, spin: true }); expect(tpl).toContain('max="4"'); expect(tpl).toContain("data-loop"); expect(tpl).toContain("data-spin"); const off = build("image-scrubber", { loop: false }).tpl; expect(off).not.toContain("data-loop");
  });
  it("escapes typed text", () => { expect(build("contact-sheet", { items: [{ image: "", caption: "<b>x</b>" }] }).tpl).not.toContain("<b>x</b>"); });
});
