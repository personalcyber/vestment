import { describe, it, expect } from "vitest";
import { imageKey, lexicalImages, parseLexical, planHeadings, setLexicalAlts } from "../src/postfix.ts";

const T = (text: string) => ({ type: "text", text });
const H = (tag: string, text: string) => ({ type: "heading", tag, children: [T(text)] });
const doc = (...children: any[]) => ({ root: { type: "root", children } });

describe("post content fixes", () => {
  it("matches an image however Ghost writes its address", () => {
    const k = "/content/images/2026/10/cat.jpg";
    for (const s of ["https://blog.example/content/images/2026/10/cat.jpg", "__GHOST_URL__/content/images/2026/10/cat.jpg", "https://blog.example/content/images/size/w1000/2026/10/cat.jpg", "https://blog.example/content/images/size/w600/format/webp/2026/10/cat.jpg"]) expect(imageKey(s), s).toBe(k);
  });
  it("fills only missing descriptions, in image cards and galleries, and keeps everything else", () => {
    const d = doc({ type: "paragraph", children: [T("hi")] }, { type: "image", src: "__GHOST_URL__/content/images/a.jpg", alt: "" }, { type: "image", src: "__GHOST_URL__/content/images/b.jpg", alt: "Keep me" },
      { type: "gallery", images: [{ src: "https://s/content/images/c.jpg", alt: "" }, { src: "https://s/content/images/d.jpg" }] });
    expect(lexicalImages(d).filter((i) => !i.alt).map((i) => imageKey(i.src))).toEqual(["/content/images/a.jpg", "/content/images/c.jpg", "/content/images/d.jpg"]);
    const r = setLexicalAlts(d, new Map([["https://s/content/images/a.jpg", "A cat"], ["https://s/content/images/b.jpg", "NEW"], ["https://s/content/images/d.jpg", "A dog"]]));
    expect(r.changed).toBe(2); const im = lexicalImages(r.doc);
    expect(im.map((i) => i.alt)).toEqual(["A cat", "Keep me", "", "A dog"]); expect((d.root.children[1] as any).alt).toBe(""); // original untouched
    expect(r.doc.root.children[0]).toEqual(d.root.children[0]);
  });
  it("demotes H1 to H2 and closes skipped levels, leaving good headings alone", () => {
    const d = doc(H("h1", "Title again"), H("h2", "Part"), H("h4", "Skipped"), H("h3", "Fine"), H("h2", "Next"), H("h6", "Deep"));
    const r = planHeadings(d);
    expect(r.changes.map((c) => `${c.from}>${c.to}`)).toEqual(["H1>H2", "H4>H3", "H6>H3"]);
    expect((r.doc.root.children as any[]).map((c) => c.tag)).toEqual(["h2", "h2", "h3", "h3", "h2", "h3"]);
    expect(planHeadings(doc(H("h2", "a"), H("h3", "b"))).changes).toEqual([]);
  });
  it("also handles Ghost's extended-heading nodes (what its editor writes)", () => {
    const d = doc({ type: "extended-heading", tag: "h1", children: [T("Dup")] }, { type: "extended-heading", tag: "h4", children: [T("Deep")] });
    expect(planHeadings(d).changes.map((c) => `${c.from}>${c.to}`)).toEqual(["H1>H2", "H4>H3"]);
  });
  it("only accepts a real Lexical document", () => {
    expect(parseLexical("{nope")).toBeNull(); expect(parseLexical(null)).toBeNull(); expect(parseLexical(JSON.stringify(doc()))).not.toBeNull();
  });
});
