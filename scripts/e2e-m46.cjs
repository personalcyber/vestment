// Tall (portrait) embeds and videos get a tall frame; landscape ones stay 16:9. Self-contained.
const { chromium } = require("playwright"); const { execFileSync } = require("node:child_process"); const os = require("node:os"); const path = require("node:path");
const dir = path.join(os.tmpdir(), "gb-m46"); execFileSync("npx", ["tsx", "scripts/fixtures-m46.ts", dir], { stdio: "inherit" });
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); console.log("ok - " + m); };
(async () => {
  const b = await chromium.launch();
  for (const w of [1100, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage(); const errs = []; p.on("pageerror", (e) => { if (!/frame|origin|youtube|tiktok|instagram/i.test(e.message)) errs.push(e.message); });
    await p.goto("file://" + dir + "/page.html"); await p.waitForTimeout(300);
    const m = await p.evaluate(() => { const o = {}; const col = document.querySelector(".gb-prose").getBoundingClientRect(); document.querySelectorAll("[data-c]").forEach((e) => { const t = e.querySelector("iframe,video,blockquote"); const r = t.getBoundingClientRect(), c = e.getBoundingClientRect(); o[e.dataset.c] = { w: Math.round(r.width), h: Math.round(r.height), card: Math.round(c.height), mid: Math.round((r.left + r.right) / 2 - (col.left + col.right) / 2), over: r.right > innerWidth + 1 }; }); return o; });
    const tall = (k) => m[k].h > m[k].w, wide = (k) => m[k].w > m[k].h;
    assert(wide("youtube") && Math.abs(m.youtube.w / m.youtube.h - 16 / 9) < 0.05, `${w}: youtube is 16:9 (${m.youtube.w}x${m.youtube.h})`);
    for (const k of ["tiktok-frame", "instagram-frame", "shorts", "portrait-attrs"]) assert(tall(k) && Math.abs(m[k].h / m[k].w - 16 / 9) < 0.06, `${w}: ${k} is a tall 9:16 frame (${m[k].w}x${m[k].h})`);
    assert(m["tiktok-frame"].h > m.youtube.h, `${w}: the portrait card is taller than the landscape one`);
    assert(m["tiktok-quote"].card >= 700, `${w}: a TikTok quote reserves room for the player (${m["tiktok-quote"].card})`);
    assert(wide("video-landscape") && tall("video-portrait") && m["video-portrait"].w <= 385, `${w}: an uploaded portrait video is narrow and tall (${m["video-portrait"].w}x${m["video-portrait"].h}), landscape stays wide`);
    for (const [k, v] of Object.entries(m)) assert(!v.over && Math.abs(v.mid) <= 2, `${w}: ${k} fits the screen and is centred`);
    assert(errs.length === 0, "no page errors: " + errs);
  }
  await b.close(); console.log("E2E-M46 PASS");
})().catch((e) => { console.error(e); process.exit(1); });
