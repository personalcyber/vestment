// The three event feed sections with dates relative to today (for e2e-m44). One page each, plus a sideways-scroll check page.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const ymd = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const events = [{ date: ymd(-5), title: "Long ago", url: "" }, { date: ymd(3), title: "Third", url: "/c/" }, { date: ymd(0), title: "First today", url: "/a/", time: "6 pm", place: "Hall" }, { date: ymd(1), title: "Second", url: "" }, { date: ymd(9), title: "Fourth", url: "" }, { date: ymd(20), title: "Fifth", url: "" }];
for (const [name, type, settings] of [["event-ticker", "event-ticker", { eventCount: 5 }], ["event-up-next", "event-up-next", { eventCount: 4 }], ["event-tickets", "event-tickets", { eventCount: 5 }]] as [string, string, object][]) {
  let t = createTheme("M44", "m44"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
  t = applyCommand(t, { op: "addSection", page: "home", type, settings: { events, ...settings } } as any); t = applyCommand(t, { op: "addSection", page: "home", type: "spacer", settings: { height: 400 } } as any);
  const f = buildTheme(t).files; const g = (k: string) => [...f.entries()].filter(([n]) => n.endsWith(k)).map(([, v]) => v).join("\n");
  const full = renderPage(t, "home", { files: f }); const tok = (full.match(/<style>[\s\S]*?<\/style>/g) ?? []).join("");
  writeFileSync(`${out}/${name}.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` + tok + `<style>${g(".css")}</style>` + /<main[\s\S]*<\/main>/.exec(full)![0] + `<script>${g(".js")}</script></html>`);
}
