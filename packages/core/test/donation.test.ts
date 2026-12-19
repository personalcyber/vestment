import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const out = (settings: object = {}) => {
  let t = createTheme("M", "m"); for (const s of [...(t.pages.home as any[])]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page: "home", type: "donation", settings } as any); const files = buildTheme(t, { preview: true }).files;
  const page = renderPage(t, "home", { files });
  return { html: /<section[^>]*gb-s-donation[\s\S]*?<\/section>/.exec(page)![0], css: String(files.get("assets/css/screen.css") ?? "") };
};
const bold = { style: "bold", suggested: 2, note: "Secure checkout", goalTarget: 1000, goalRaised: 640, goalSupporters: 12 };

describe("donations styles", () => {
  it("plain is the default and keeps today's markup", () => {
    const h = out().html;
    expect(h).toContain('<ul class="gb-don-amts"><li><a class="gb-btn" href="#">$5</a></li>'); expect(h).not.toMatch(/gb-don-(tidy|card|bold|badge|goal|note)/); expect(h).not.toContain("data-portal");
    const norm = (x: string) => x.replace(/data-gb-id="[^"]*"/, ""); expect(norm(out({ style: "plain", suggested: 2, goalTarget: 100, note: "x" }).html)).toBe(norm(h));
  });
  it("tidy adds tiles; card adds badge, note and picture; neither draws a goal", () => {
    expect(out({ style: "tidy", suggested: 2, note: "n", goalTarget: 10 }).html).not.toMatch(/gb-don-(badge|note|goal)/);
    const c = out({ style: "card", suggested: 2, note: "Receipts provided", goalTarget: 10 }).html;
    expect(c).toContain("gb-don-card"); expect(c).toContain(">Most popular<"); expect(c).toContain("aria-describedby"); expect(c).toContain("Receipts provided"); expect(c).not.toContain("gb-don-goal");
    expect(out({ style: "card" }).html).not.toMatch(/gb-don-(badge|note|img)/);
  });
  it("bold: goal with real text figures, capped percentage, count-up hook, decorative bar", () => {
    const h = out(bold).html;
    expect(h).toContain("gb-don-bold"); expect(h).toContain('data-gb-countup="640"'); expect(h).toContain("raised of $1,000"); expect(h).toContain("64%"); expect(h).toContain("12 supporters"); expect(h).toContain('class="gb-don-bar" aria-hidden="true"'); expect(h).toContain("data-gb-don");
    expect(out({ ...bold, goalRaised: 5000 }).html).toContain("--gb-don-pct:100");
    expect(out({ ...bold, goalTarget: 0 }).html).not.toContain("gb-don-goal");
    expect(out({ ...bold, motion: false }).html).not.toContain("data-gb-don");
  });
  it("Ghost mode sends one Donate button to the site-relative Portal support link", () => {
    for (const style of ["plain", "tidy", "card", "bold"]) {
      const h = out({ style, linkMode: "ghost" }).html;
      expect(h).toContain('href="/#/portal/support" data-portal="support">Donate<'); expect(h).not.toContain("$25"); expect(h).not.toMatch(/https?:\/\//);
    }
  });
  it("frequency off: no toggle markup; on: two labelled groups with their own links, unique badge ids", () => {
    const amounts = [{ label: "$5", url: "https://p/5", monthlyUrl: "https://p/5m" }, { label: "$10", url: "https://p/10" }];
    expect(out({ amounts }).html).not.toMatch(/gb-don-(freq|grp|gl)/);
    for (const style of ["plain", "card", "bold"]) {
      const h = out({ style, amounts, frequency: true, suggested: 1, otherUrl: "https://p/o", otherMonthlyUrl: "https://p/om" }).html;
      expect(h).toContain("data-gb-don-freq"); expect(h).toContain('data-freq="once"'); expect(h).toContain('data-freq="monthly"');
      expect(h).toContain(">One-off</p>"); expect(h).toContain(">Monthly</p>");
      expect(h).toContain('href="https://p/5m"'); expect(h).toContain('href="https://p/10"'); expect(h).toContain('href="https://p/om"');
      expect((h.match(/href="https:\/\/p\/10"/g) ?? []).length).toBe(2); // no monthly link set: falls back
      if (style !== "plain") { const ids = [...h.matchAll(/class="gb-don-badge" id="([^"]+)"/g)].map((m) => m[1]); expect(ids.length).toBe(2); expect(new Set(ids).size).toBe(2); }
    }
    expect(out({ linkMode: "ghost", frequency: true }).html).not.toContain("gb-don-freq");
  });
  it("the toggle script and its CSS ship", () => {
    const { css } = out({ frequency: true });
    expect(css).toContain(".gb-don-tog");
    let t = createTheme("M", "m"); expect(String(buildTheme(t, { preview: true }).files.get("assets/js/main.js") ?? "")).toContain("data-gb-don-freq");
  });
});
