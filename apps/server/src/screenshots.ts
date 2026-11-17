import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
/** Optional page screenshots (phone/tablet/desktop, up to 2×). Needs Playwright and a Chromium; without them the feature is simply unavailable. */
export type Device = "phone" | "tablet" | "desktop";
export const DEVICES: Record<Device, { width: number; height: number }> = { phone: { width: 390, height: 844 }, tablet: { width: 820, height: 1180 }, desktop: { width: 1280, height: 800 } };
export interface ShotRequest { html: string; /** published path under the preview-asset base -> file bytes and type */ assets: Map<string, { bytes: Uint8Array; type: string }>; base: string; device: Device; scale: 1 | 2; dark: boolean; full: boolean }
export interface Shooter { available(): Promise<{ ok: boolean; reason?: string }>; shoot(r: ShotRequest): Promise<Uint8Array> }
export class ShotError extends Error { constructor(message: string, public status = 502) { super(message); } }

const ORIGIN = "http://theme.invalid";
/**
 * Renders with a browser that is allowed to see ONLY this page and its own theme files. Everything else (a custom code-injection script reaching for the internet or
 * an internal address, an image from another site) is aborted, so a screenshot can never be used to probe the network the editor runs on.
 */
const defaultLoader = (env: NodeJS.ProcessEnv): (() => Promise<any>) => async () => {
  if (env.GHOSTBUILDER_PLAYWRIGHT) { const m = await import(pathToFileURL(resolve(env.GHOSTBUILDER_PLAYWRIGHT)).href); return m.default ?? m; } // a Playwright installed somewhere else (a global install, a shared tools folder)
  const m = await import("playwright" as string); return m.default ?? m;
};
export function playwrightShooter(loader: () => Promise<any> = defaultLoader(process.env), env: NodeJS.ProcessEnv = process.env): Shooter {
  let chain: Promise<unknown> = Promise.resolve(); // one browser at a time
  const launch = async (pw: any) => pw.chromium.launch({ headless: true, ...(env.GHOSTBUILDER_CHROMIUM ? { executablePath: env.GHOSTBUILDER_CHROMIUM } : {}), ...(env.GHOSTBUILDER_CHROMIUM_NOSANDBOX === "1" ? { args: ["--no-sandbox"] } : {}) });
  return {
    async available() {
      let pw: any; try { pw = await loader(); } catch { return { ok: false, reason: "Playwright isn't installed on this server (npm install playwright, then npx playwright install chromium)." }; }
      try { const b = await launch(pw); await b.close(); return { ok: true }; } catch (e) { return { ok: false, reason: `Chromium can't start here: ${String((e as Error).message).split("\n")[0].slice(0, 160)}` }; }
    },
    shoot(r) {
      const run = async (): Promise<Uint8Array> => {
        let pw: any; try { pw = await loader(); } catch { throw new ShotError("Screenshots need Playwright on the server (see docs/DEPLOY.md).", 501); }
        let browser: any; try { browser = await launch(pw); } catch (e) { throw new ShotError(`Chromium can't start: ${String((e as Error).message).split("\n")[0].slice(0, 160)}`, 501); }
        try {
          const size = DEVICES[r.device]; const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: r.scale, colorScheme: r.dark ? "dark" : "light", acceptDownloads: false, serviceWorkers: "block", isMobile: r.device === "phone", hasTouch: r.device !== "desktop" });
          const page = await ctx.newPage();
          await page.route("**/*", (route: any) => {
            const u = new URL(route.request().url());
            if (u.origin === ORIGIN && u.pathname === "/") return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: r.html });
            if (u.origin === ORIGIN && u.pathname.startsWith(r.base)) { const f = r.assets.get(decodeURIComponent(u.pathname.slice(r.base.length))); if (f) return route.fulfill({ status: 200, contentType: f.type, body: Buffer.from(f.bytes) }); return route.fulfill({ status: 404, body: "" }); }
            if (u.protocol === "data:") return route.continue();
            return route.abort("blockedbyclient");
          });
          await page.goto(`${ORIGIN}/`, { waitUntil: "load", timeout: 20_000 }); await page.waitForTimeout(400);
          // scroll once so lazy images and reveal-on-scroll sections are in place, then back to the top
          await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { window.scrollTo(0, y); await new Promise((res) => setTimeout(res, 40)); } window.scrollTo(0, 0); });
          await page.waitForTimeout(250);
          return new Uint8Array(await page.screenshot({ fullPage: r.full, type: "png", timeout: 20_000 }));
        } catch (e) { if (e instanceof ShotError) throw e; throw new ShotError(`The screenshot failed: ${String((e as Error).message).split("\n")[0].slice(0, 160)}`); }
        finally { await browser.close().catch(() => {}); }
      };
      const p = chain.then(run, run); chain = p.catch(() => {}); return p;
    },
  };
}
