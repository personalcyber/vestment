/** Core Web Vitals for a site, with the few fixes worth doing in plain words (FR-SEO-13 / FR-PERF-02). Two engines: the built-in browser test (default, nothing leaves for Google) and Google's PageSpeed Insights (opt-in). */
import { LabError, playwrightLab, type LabData, type LabRunner } from "./speedLab.ts";
export type Engine = "builtin" | "google";
export interface SpeedConfig { psiApi: string; apiKey?: string; /** Which test runs when the request doesn't say (VESTMENT_SPEED_ENGINE). */ engine?: Engine; /** The browser behind the built-in test (tests replace it). */ lab?: LabRunner }
export const DEFAULT_SPEED: SpeedConfig = { psiApi: "https://www.googleapis.com/pagespeedonline/v5/runPagespeed", engine: "builtin" };

export type Rating = "good" | "needs-work" | "poor" | "unknown";
export interface Metric { id: "lcp" | "cls" | "tbt" | "fcp"; label: string; value: number | null; display: string; rating: Rating }
export interface Fix { id: string; title: string; plain: string; savingsMs?: number }
export interface SpeedReport {
  /** Which test produced this report; a built-in score and Google's are not directly comparable. */ engine?: Engine;
  url: string; strategy: "mobile" | "desktop"; at: number; score: number | null;
  metrics: Metric[]; field: { lcp?: Rating; cls?: Rating; inp?: Rating } | null; fixes: Fix[];
}
export class SpeedError extends Error { constructor(message: string, public status = 502) { super(message); } }

/** Google's published "good / needs improvement" thresholds. */
const T = { lcp: [2500, 4000], cls: [0.1, 0.25], tbt: [200, 600], fcp: [1800, 3000] } as const;
const rate = (id: keyof typeof T, v: number | null): Rating => (v === null ? "unknown" : v <= T[id][0] ? "good" : v <= T[id][1] ? "needs-work" : "poor");

/** Plain-words advice for the audits that most often matter on a Ghost site. Unlisted audits are ignored on purpose: a short list people act on beats a long one. */
export const FIXES: Record<string, { title: string; plain: string }> = {
  "largest-contentful-paint-element": { title: "The biggest thing on the page loads slowly", plain: "The main image or heading takes too long to appear. Use a smaller hero image, and don't lazy-load the first image." },
  "render-blocking-resources": { title: "Files hold up the first paint", plain: "Scripts or stylesheets in the page head delay what visitors see. Remove code-injection scripts you no longer use." },
  "unused-javascript": { title: "Unused JavaScript", plain: "Visitors download scripts they never run. Remove tracking or widget code you don't need from Code injection." },
  "unused-css-rules": { title: "Unused CSS", plain: "Some styles aren't used on this page. Using fewer different sections on a page keeps the theme's CSS small." },
  "modern-image-formats": { title: "Images could be much smaller", plain: "Upload images as WebP or JPEG at the size they're shown, not full-size camera photos." },
  "uses-optimized-images": { title: "Images are heavier than they need to be", plain: "Compress images before uploading. Ghost resizes them, but starting smaller helps." },
  "uses-responsive-images": { title: "Images are larger than their space", plain: "Images are bigger than the area they fill. Upload them closer to their display size." },
  "offscreen-images": { title: "Images below the fold load too early", plain: "Make sure images further down the page load lazily (the theme does this by default)." },
  "unsized-images": { title: "Images without a size cause the page to jump", plain: "Pick library images so the theme can set their size, which stops text shifting as pictures load." },
  "layout-shift-elements": { title: "Parts of the page move as it loads", plain: "Something is pushing content around after it appears. Check embeds, ads and web fonts near the top." },
  "font-display": { title: "Text is invisible while fonts load", plain: "Use fewer font files, or the system fonts the theme starts with." },
  "server-response-time": { title: "The server is slow to answer", plain: "Your Ghost host is slow to respond. A faster plan or a CDN in front of the site helps." },
  "uses-text-compression": { title: "Text isn't compressed", plain: "Ask your host to turn on gzip or brotli compression." },
  "third-party-summary": { title: "Third-party code is slowing the page", plain: "Embeds, analytics and widgets add weight. Keep only the ones you really use." },
  "total-byte-weight": { title: "The page is heavy", plain: "Too much is downloaded. Use fewer large images and embeds on this page." },
  "dom-size": { title: "The page has a lot of elements", plain: "Very long pages are slow. Split long lists across pages (the post list can use pages or load-more)." },
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const fieldRating = (c: unknown): Rating => (c === "FAST" ? "good" : c === "AVERAGE" ? "needs-work" : c === "SLOW" ? "poor" : "unknown");

/** The test the request asks for, else the configured one, else the built-in one. */
export async function runSpeed(cfg: SpeedConfig, siteUrl: string, strategy: "mobile" | "desktop", engine?: Engine): Promise<SpeedReport> {
  if ((engine ?? cfg.engine ?? "builtin") === "google") return runGoogle(cfg, siteUrl, strategy);
  cfg.lab ??= playwrightLab();
  try { return buildLabReport(siteUrl, strategy, await cfg.lab.run(siteUrl, strategy)); }
  catch (e) { if (e instanceof LabError) throw new SpeedError(e.message, e.status); throw e; }
}

// ---------- built-in test: turn what the browser measured into the same report ----------
/** Lighthouse's published scoring curves (p10 = the value that scores 90, median = the value that scores 50), so a built-in score reads like other tools' mobile scores. */
const CURVE = { fcp: [1800, 3000, 10], lcp: [2500, 4000, 25], tbt: [200, 600, 30], cls: [0.1, 0.25, 25] } as const;
function erf(x: number): number { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; }
function curveScore(id: keyof typeof CURVE, v: number): number {
  const [p10, median] = CURVE[id]; if (v <= p10) return 1;
  const x = (Math.log(Math.max(v, Number.MIN_VALUE) / median) * 0.9061938024368232) / -Math.log(p10 / median);
  return Math.min(1, Math.max(0, (1 - erf(x)) / 2));
}
const fmtMs = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const kb = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

export function buildLabReport(siteUrl: string, strategy: "mobile" | "desktop", d: LabData): SpeedReport {
  if (d.fcp === null && d.lcp === null) throw new SpeedError("The page never painted anything in the test browser, so there is nothing to measure.");
  const m = (id: Metric["id"], label: string, value: number | null, display: string): Metric => ({ id, label, value, display, rating: rate(id, value) });
  const metrics: Metric[] = [
    m("lcp", "Largest Contentful Paint", d.lcp, d.lcp === null ? "" : fmtMs(d.lcp)), m("cls", "Layout shift (CLS)", d.cls, d.cls.toFixed(d.cls < 0.1 ? 3 : 2)),
    m("tbt", "Blocking time (TBT)", d.tbt, fmtMs(d.tbt)), m("fcp", "First paint (FCP)", d.fcp, d.fcp === null ? "" : fmtMs(d.fcp)),
  ];
  let sum = 0, weight = 0; for (const id of ["fcp", "lcp", "tbt", "cls"] as const) { const v = id === "cls" ? d.cls : d[id]; if (v === null) continue; sum += curveScore(id, v) * CURVE[id][2]; weight += CURVE[id][2]; }
  const score = weight ? Math.round((sum / weight) * 100) : null;

  const f: Record<string, string | undefined> = {}; const saving: Record<string, number> = {};
  const total = d.resources.reduce((t, r) => t + r.bytes, 0); const third = d.resources.filter((r) => r.thirdParty);
  const lcpImg = d.lcpElement?.url ? d.images.find((i) => i.url === d.lcpElement!.url) : undefined;
  if (d.lcp !== null && d.lcp > 2500 && d.lcpElement) f["largest-contentful-paint-element"] = d.lcpElement.lazy ? "The biggest thing on the page is set to load lazily. Don't lazy-load the first image." : lcpImg && lcpImg.bytes > 200_000 ? `The main image is ${kb(lcpImg.bytes)}. Use a smaller hero image.` : undefined;
  if (d.renderBlocking > 4) f["render-blocking-resources"] = `${d.renderBlocking} scripts or stylesheets in the page head delay the first paint. Remove code-injection scripts you no longer use.`;
  const heavyOld = d.images.filter((i) => /\.(jpe?g|png|gif|bmp)(\?|$)/i.test(i.url) && i.bytes > 100_000);
  if (heavyOld.length) { const b = heavyOld.reduce((t, i) => t + i.bytes, 0); f["modern-image-formats"] = `${heavyOld.length} image${heavyOld.length > 1 ? "s" : ""} (${kb(b)} together) could be much smaller as WebP. Upload WebP or JPEG at the size shown, not full-size camera photos.`; saving["modern-image-formats"] = b * 0.4 / 200; }
  const big = d.images.filter((i) => i.renderedWidth > 0 && i.naturalWidth > i.renderedWidth * 2 && i.bytes > 50_000);
  if (big.length) f["uses-responsive-images"] = `${big.length} image${big.length > 1 ? "s are" : " is"} more than twice as wide as the space they fill. Upload them closer to their display size.`;
  const unsized = d.images.filter((i) => !i.sized && i.renderedWidth > 0);
  if (unsized.length && d.cls > 0.02) f["unsized-images"] = `${unsized.length} image${unsized.length > 1 ? "s have" : " has"} no set size, so text can jump as they load.`;
  if (d.cls > 0.1) f["layout-shift-elements"] = `The page moves as it loads (${d.shifted} shift${d.shifted === 1 ? "" : "s"}). Check embeds, ads and web fonts near the top.`;
  if (d.ttfb !== null && d.ttfb > 800) { f["server-response-time"] = `The server took ${fmtMs(d.ttfb)} to start answering (includes the test's simulated connection). A faster plan or a CDN in front of the site helps.`; saving["server-response-time"] = d.ttfb - 800; }
  const uncompressed = d.resources.filter((r) => /^(document|stylesheet|script)$/.test(r.type) && r.bytes > 4_000 && !/gzip|br|zstd|deflate/.test(r.encoding) && !r.thirdParty);
  if (uncompressed.length) f["uses-text-compression"] = `${uncompressed.length} text file${uncompressed.length > 1 ? "s are" : " is"} sent uncompressed. Ask your host to turn on gzip or brotli.`;
  const thirdBytes = third.reduce((t, r) => t + r.bytes, 0);
  if (third.length && (thirdBytes > 300_000 || thirdBytes > total * 0.4)) f["third-party-summary"] = `${third.length} files from other sites add ${kb(thirdBytes)}. Keep only the embeds, analytics and widgets you really use.`;
  if (total > 3_000_000) f["total-byte-weight"] = `The page downloads ${kb(total)}. Use fewer large images and embeds on this page.`;
  if (d.dom > 1500) f["dom-size"] = `The page has ${d.dom} elements. Split long lists across pages.`;
  const fixes: Fix[] = Object.keys(f).filter((id) => f[id]).map((id) => ({ id, title: FIXES[id].title, plain: f[id]!, savingsMs: saving[id] ? Math.round(saving[id]) : undefined }))
    .sort((x, y) => (y.savingsMs ?? 0) - (x.savingsMs ?? 0)).slice(0, 6);
  return { engine: "builtin", url: siteUrl, strategy, at: Date.now(), score, metrics, field: null, fixes };
}

async function runGoogle(cfg: SpeedConfig, siteUrl: string, strategy: "mobile" | "desktop"): Promise<SpeedReport> {
  const p = new URLSearchParams({ url: siteUrl, strategy, category: "performance" }); if (cfg.apiKey) p.set("key", cfg.apiKey);
  let res: Response;
  try { res = await fetch(`${cfg.psiApi}?${p}`, { signal: AbortSignal.timeout(90_000), redirect: "error", headers: { Accept: "application/json" } }); }
  catch { throw new SpeedError("Could not reach Google PageSpeed Insights. Check this server's internet access and try again."); }
  if (res.status === 429) throw new SpeedError("Google's speed test is rate-limited right now. Try again in a few minutes.", 429);
  if (res.status === 400) throw new SpeedError("Google couldn't test this address. It has to be a public site that Google can reach.", 400);
  if (!res.ok) throw new SpeedError(`Google PageSpeed Insights answered ${res.status}.`);
  let j: any; try { j = await res.json(); } catch { throw new SpeedError("Google sent an unreadable answer."); }
  const lh = j?.lighthouseResult; if (!lh?.audits) throw new SpeedError("Google's answer had no results. The site may be unreachable.");
  const a = lh.audits; const val = (id: string) => num(a[id]?.numericValue); const disp = (id: string) => String(a[id]?.displayValue ?? "").slice(0, 30);
  const metrics: Metric[] = ([["lcp", "Largest Contentful Paint", "largest-contentful-paint"], ["cls", "Layout shift (CLS)", "cumulative-layout-shift"], ["tbt", "Blocking time (TBT)", "total-blocking-time"], ["fcp", "First paint (FCP)", "first-contentful-paint"]] as const)
    .map(([id, label, audit]) => { const v = val(audit); return { id, label, value: v, display: disp(audit), rating: rate(id, v) }; });
  const fm = j?.loadingExperience?.metrics; const field = fm ? { lcp: fieldRating(fm.LARGEST_CONTENTFUL_PAINT_MS?.category), cls: fieldRating(fm.CUMULATIVE_LAYOUT_SHIFT_SCORE?.category), inp: fieldRating(fm.INTERACTION_TO_NEXT_PAINT?.category) } : null;
  const fixes: Fix[] = Object.keys(FIXES).filter((id) => { const s = num(a[id]?.score); return s !== null && s < 0.9; })
    .map((id) => ({ id, ...FIXES[id], savingsMs: num(a[id]?.details?.overallSavingsMs) ?? undefined }))
    .sort((x, y) => (y.savingsMs ?? 0) - (x.savingsMs ?? 0)).slice(0, 6);
  const score = num(lh.categories?.performance?.score);
  return { engine: "google", url: siteUrl, strategy, at: Date.now(), score: score === null ? null : Math.round(score * 100), metrics, field, fixes };
}
