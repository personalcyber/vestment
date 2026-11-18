// The five media sections as theme output (for e2e-m45): one page each.
import { writeFileSync, mkdirSync } from "node:fs";
import { applyCommand, buildTheme, createTheme, renderPage } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const pages: [string, string, object][] = [["photo-deck", "photo-deck", {}], ["story-circles", "story-circles", { seconds: 3 }], ["vinyl-player", "vinyl-player", { src: "https://example.invalid/a.mp3" }], ["contact-sheet", "contact-sheet", {}], ["image-scrubber", "image-scrubber", {}], ["scrub-spin", "image-scrubber", { spin: true, loop: false }]];
for (const [name, type, settings] of pages) {
  let t = createTheme("M45", "m45"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
  t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); t = applyCommand(t, { op: "addSection", page: "home", type: "spacer", settings: { height: 400 } } as any);
  const f = buildTheme(t).files; const g = (k: string) => [...f.entries()].filter(([n]) => n.endsWith(k)).map(([, v]) => v).join("\n");
  const full = renderPage(t, "home", { files: f }); const tok = (full.match(/<style>[\s\S]*?<\/style>/g) ?? []).join("");
  writeFileSync(`${out}/${name}.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` + tok + `<style>${g(".css")}</style>` + /<main[\s\S]*<\/main>/.exec(full)![0] + `<script>${g(".js")}</script></html>`);
}
