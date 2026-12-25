import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { isPrivateIp } from "./urlGuard.ts";
/**
 * The built-in speed test: loads the live site in the server's own Chromium (the one used for screenshots), slowed down like a phone on a mobile connection,
 * and measures what that browser reports. No request leaves for Google. It measures; `buildLabReport` in speed.ts turns the numbers into the report people read.
 */
export type Strategy = "mobile" | "desktop";
export interface LabResource { url: string; type: string; bytes: number; status: number; encoding: string; thirdParty: boolean }
export interface LabImage { url: string; naturalWidth: number; renderedWidth: number; sized: boolean; lazy: boolean; bytes: number }
export interface LabData {
  fcp: number | null; lcp: number | null; cls: number; tbt: number; ttfb: number | null; dom: number;
  lcpElement: { tag: string; url?: string; lazy: boolean } | null; shifted: number; renderBlocking: number;
  resources: LabResource[]; images: LabImage[];
}
export class LabError extends Error { constructor(message: string, public status = 502) { super(message); } }
export interface LabRunner { available(): Promise<{ ok: boolean; reason?: string }>; run(url: string, strategy: Strategy): Promise<LabData> }

/** What the test pretends to be. The slow-phone numbers are Lighthouse's "simulated slow 4G" so results can be compared with other tools' mobile runs. */
export const PROFILES: Record<Strategy, { viewport: { width: number; height: number }; isMobile: boolean; cpu: number; down: number; up: number; rtt: number; ua?: string }> = {
  mobile: { viewport: { width: 412, height: 823 }, isMobile: true, cpu: 4, down: 1.6 * 1024 * 1024 / 8, up: 750 * 1024 / 8, rtt: 150,
    ua: "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36" },
  desktop: { viewport: { width: 1350, height: 940 }, isMobile: false, cpu: 1, down: 10 * 1024 * 1024 / 8, up: 5 * 1024 * 1024 / 8, rtt: 40 },
};

/**
 * These two run inside the page, so they are plain source text: tsx and esbuild add a `__name` helper to a function they compile, and that helper does not exist in the page.
 * COLLECT runs before the page's own scripts and keeps what the browser reports; INSPECT runs once the page has settled.
 */
const COLLECT = `(() => {
  const s = (window.__gbLab = { fcp: null, lcp: null, lcpEl: null, cls: 0, long: [], shifted: 0 });
  const obs = (type, fn) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true }); } catch (e) { /* not supported */ } };
  obs("paint", (e) => { if (e.name === "first-contentful-paint") s.fcp = e.startTime; });
  obs("largest-contentful-paint", (e) => { s.lcp = e.startTime; const el = e.element; s.lcpEl = el ? { tag: el.tagName.toLowerCase(), url: e.url || undefined, lazy: !!el.getAttribute && el.getAttribute("loading") === "lazy" } : null; });
  obs("longtask", (e) => { s.long.push([e.startTime, e.duration]); });
  let win = []; let winValue = 0;
  obs("layout-shift", (e) => {
    if (e.hadRecentInput) return;
    if (win.length && (e.startTime - win[win.length - 1] > 1000 || e.startTime - win[0] > 5000)) { win = []; winValue = 0; }
    win.push(e.startTime); winValue += e.value; s.cls = Math.max(s.cls, winValue); s.shifted += (e.sources || []).length ? 1 : 0;
  });
})()`;
const READ = `(() => { const s = window.__gbLab; const nav = performance.getEntriesByType("navigation")[0]; return Object.assign({}, s, { ttfb: nav ? nav.responseStart : null }); })()`;
const INSPECT = `(() => {
  const abs = (u) => { try { return new URL(u, location.href).href; } catch (e) { return u; } };
  const images = Array.from(document.images).map((i) => ({ url: abs(i.currentSrc || i.src), naturalWidth: i.naturalWidth, renderedWidth: Math.round(i.getBoundingClientRect().width), sized: i.hasAttribute("width") && i.hasAttribute("height"), lazy: i.loading === "lazy", bytes: 0 })).filter((i) => i.url.indexOf("http") === 0);
  const blocking = document.head.querySelectorAll("script[src]:not([async]):not([defer]):not([type=module]), link[rel=stylesheet]:not([media=print])").length;
  return { dom: document.getElementsByTagName("*").length, images, renderBlocking: blocking };
})()`;

const SETTLE_MS = 2500, IDLE_CAP_MS = 20_000;
const defaultLoader = (env: NodeJS.ProcessEnv): (() => Promise<any>) => async () => {
  if (env.VESTMENT_PLAYWRIGHT) { const m = await import(pathToFileURL(resolve(env.VESTMENT_PLAYWRIGHT)).href); return m.default ?? m; }
  try { const m = await import("playwright" as string); return m.default ?? m; }
  catch { const m = await import("playwright-core" as string); return m.default ?? m; }
};

/** Names that resolve to a private address are refused for everything except the site itself (the page may use any public host, as a visitor's browser would). */
async function publicHost(host: string, cache: Map<string, boolean>): Promise<boolean> {
  const h = host.replace(/^\[|\]$/g, ""); const hit = cache.get(h); if (hit !== undefined) return hit;
  let ok: boolean;
  if (isIP(h)) ok = !isPrivateIp(h);
  else { try { const a = await lookup(h, { all: true }); ok = a.length > 0 && !a.some((x) => isPrivateIp(x.address)); } catch { ok = false; } }
  cache.set(h, ok); return ok;
}

export function playwrightLab(loader: () => Promise<any> = defaultLoader(process.env), env: NodeJS.ProcessEnv = process.env): LabRunner {
  let chain: Promise<unknown> = Promise.resolve(); // one browser at a time: a second test would slow the first one's numbers
  const launch = async (pw: any) => pw.chromium.launch({ headless: true, ...(env.VESTMENT_CHROMIUM ? { executablePath: env.VESTMENT_CHROMIUM } : {}), ...(env.VESTMENT_CHROMIUM_NOSANDBOX === "1" ? { args: ["--no-sandbox"] } : {}) });
  return {
    async available() {
      let pw: any; try { pw = await loader(); } catch { return { ok: false, reason: "Playwright isn't installed on this server (npm install playwright, then npx playwright install chromium)." }; }
      try { const b = await launch(pw); await b.close(); return { ok: true }; } catch (e) { return { ok: false, reason: `Chromium can't start here: ${String((e as Error).message).split("\n")[0].slice(0, 160)}` }; }
    },
    run(siteUrl, strategy) {
      const task = async (): Promise<LabData> => {
        let pw: any; try { pw = await loader(); } catch { throw new LabError("The built-in speed test needs Playwright and Chromium on the server (see docs/DEPLOY.md).", 501); }
        let browser: any; try { browser = await launch(pw); } catch (e) { throw new LabError(`Chromium can't start: ${String((e as Error).message).split("\n")[0].slice(0, 160)}`, 501); }
        try {
          const p = PROFILES[strategy]; const site = new URL(siteUrl);
          const ctx = await browser.newContext({ viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.isMobile, deviceScaleFactor: p.isMobile ? 2 : 1, serviceWorkers: "block", acceptDownloads: false, ...(p.ua ? { userAgent: p.ua } : {}) });
          await ctx.addInitScript({ content: COLLECT });
          const page = await ctx.newPage(); const hosts = new Map<string, boolean>();
          await page.route("**/*", async (route: any) => {
            const u = new URL(route.request().url());
            if (u.protocol === "data:" || u.protocol === "blob:") return route.continue();
            if ((u.protocol !== "http:" && u.protocol !== "https:") || u.username || u.password) return route.abort("blockedbyclient");
            if (u.host === site.host || await publicHost(u.hostname, hosts)) return route.continue();
            return route.abort("blockedbyclient"); // the page asked for an internal address: never let a speed test probe the network the editor runs on
          });
          const cdp = await ctx.newCDPSession(page);
          await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
          await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: p.rtt, downloadThroughput: p.down, uploadThroughput: p.up });
          if (p.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: p.cpu });
          const reqs = new Map<string, { url: string; type: string; status: number; encoding: string; bytes: number }>();
          cdp.on("Network.responseReceived", (e: any) => { reqs.set(e.requestId, { url: e.response.url, type: String(e.type ?? "").toLowerCase(), status: e.response.status, encoding: String(e.response.headers?.["content-encoding"] ?? e.response.headers?.["Content-Encoding"] ?? "").toLowerCase(), bytes: 0 }); });
          cdp.on("Network.loadingFinished", (e: any) => { const r = reqs.get(e.requestId); if (r) r.bytes = e.encodedDataLength ?? 0; });
          let res: any;
          try { res = await page.goto(site.href, { waitUntil: "load", timeout: 45_000 }); }
          catch (e) { throw new LabError(`The test browser couldn't open ${site.host}: ${String((e as Error).message).split("\n")[0].replace(/^page\.goto: /, "").slice(0, 140)}`); }
          if (!res || res.status() >= 400) throw new LabError(`${site.host} answered ${res?.status() ?? "nothing"}, so there is nothing to measure.`, 502);
          await page.waitForLoadState("networkidle", { timeout: IDLE_CAP_MS }).catch(() => {}); await page.waitForTimeout(SETTLE_MS);
          const m = await page.evaluate(READ);
          const ins = await page.evaluate(INSPECT) as { dom: number; images: LabImage[]; renderBlocking: number };
          const resources: LabResource[] = [...reqs.values()].filter((r) => /^https?:/.test(r.url)).map((r) => ({ ...r, thirdParty: new URL(r.url).host !== site.host }));
          const byUrl = new Map(resources.map((r) => [r.url, r.bytes])); const images = ins.images.map((i: LabImage) => ({ ...i, bytes: byUrl.get(i.url) ?? 0 }));
          // total blocking time: the part of each long task over 50 ms, counted from the first paint until the page had settled
          const fcp = m.fcp as number | null; const tbt = fcp === null ? 0 : (m.long as number[][]).filter(([start]) => start >= fcp).reduce((t, [, d]) => t + Math.max(0, d - 50), 0);
          return { fcp, lcp: m.lcp, cls: m.cls, tbt, ttfb: m.ttfb, dom: ins.dom, lcpElement: m.lcpEl, shifted: m.shifted, renderBlocking: ins.renderBlocking, resources, images };
        } catch (e) { if (e instanceof LabError) throw e; throw new LabError(`The speed test failed: ${String((e as Error).message).split("\n")[0].slice(0, 160)}`); }
        finally { await browser.close().catch(() => {}); }
      };
      const p = chain.then(task, task); chain = p.catch(() => {}); return p;
    },
  };
}
