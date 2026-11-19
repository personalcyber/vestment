// Embed and video cards in post content, as Ghost writes them, plus the deployed theme's CSS and JS (for e2e-m46).
import { writeFileSync, mkdirSync } from "node:fs";
import { buildTheme, createFromTemplate } from "@ghost-editor/core";
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const t: any = createFromTemplate("blank", "M", "m"); const f = buildTheme(t).files;
const card = (id: string, inner: string, cls = "kg-embed-card") => `<figure data-c="${id}" class="kg-card ${cls}">${inner}</figure>`;
const body = [
  card("youtube", `<iframe width="200" height="113" src="https://www.youtube.com/embed/abc" frameborder="0"></iframe>`),
  card("tiktok-frame", `<iframe src="https://www.tiktok.com/embed/v2/123" width="325" height="580"></iframe>`),
  card("instagram-frame", `<iframe src="https://www.instagram.com/reel/abc/embed" width="400" height="500"></iframe>`),
  card("shorts", `<iframe src="https://www.youtube.com/shorts/abc" width="200" height="113"></iframe>`),
  card("portrait-attrs", `<iframe src="https://video.example/v/1" width="360" height="640"></iframe>`),
  card("tiktok-quote", `<blockquote class="tiktok-embed" data-video-id="1"><section>TikTok</section></blockquote>`),
  card("video-landscape", `<div class="kg-video-container"><video src="x.mp4" width="1920" height="1080" controls></video></div>`, "kg-video-card"),
  card("video-portrait", `<div class="kg-video-container"><video src="x.mp4" width="1080" height="1920" controls></video></div>`, "kg-video-card"),
].join("");
writeFileSync(`${out}/page.html`, `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="screen.css"></head><body><main class="gb-section" style="max-width:800px;margin:auto;padding:0 1rem"><article class="gb-prose">${body}</article></main><script src="main.js"></script></body></html>`);
writeFileSync(`${out}/main.js`, f.get("assets/js/main.js") as string); writeFileSync(`${out}/screen.css`, f.get("assets/css/screen.css") as string);
