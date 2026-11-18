// The five "posts + sidebar" sections as theme output rendered with sample posts (for e2e-m43): one page per section, plus a flipped one.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const TYPES = ["feed-events-aside", "feed-picks-aside", "feed-join-aside", "feed-noticeboard-aside", "feed-tabs-aside"];
const variants: [string, string, object][] = [...TYPES.map((t) => [t, t, {}] as [string, string, object]), ["flipped", "feed-tabs-aside", { sidebarSide: "start", sticky: false }], ["capped", "feed-events-aside", { eventCount: 2, events: [{ date: "2020-01-01", title: "Long ago" }, { date: "2099-03-01", title: "Third" }, { date: "2099-01-01", title: "First" }, { date: "2099-02-01", title: "Second" }, { date: "2099-04-01", title: "Fourth" }] }]];
for (const [name, type, settings] of variants) {
  let t = createTheme("M43", "m43"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
  t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); t = applyCommand(t, { op: "addSection", page: "home", type: "spacer", settings: { height: 400 } } as any);
  const f = buildTheme(t).files; const g = (k: string) => [...f.entries()].filter(([n]) => n.endsWith(k)).map(([, v]) => v).join("\n");
  const full = renderPage(t, "home", { files: f }); const tok = (full.match(/<style>[\s\S]*?<\/style>/g) ?? []).join("");
  writeFileSync(`${out}/${name}.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` + tok + `<style>${g(".css")}</style>` + /<main[\s\S]*<\/main>/.exec(full)![0] + `<script>${g(".js")}</script></html>`);
}
