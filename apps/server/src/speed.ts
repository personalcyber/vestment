/** Core Web Vitals for a site from Google's PageSpeed Insights, with the few fixes worth doing in plain words (FR-SEO-13 / FR-PERF-02). */
export interface SpeedConfig { psiApi: string; apiKey?: string }
export const DEFAULT_SPEED: SpeedConfig = { psiApi: "https://www.googleapis.com/pagespeedonline/v5/runPagespeed" };

export type Rating = "good" | "needs-work" | "poor" | "unknown";
export interface Metric { id: "lcp" | "cls" | "tbt" | "fcp"; label: string; value: number | null; display: string; rating: Rating }
export interface Fix { id: string; title: string; plain: string; savingsMs?: number }
export interface SpeedReport {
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

export async function runSpeed(cfg: SpeedConfig, siteUrl: string, strategy: "mobile" | "desktop"): Promise<SpeedReport> {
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
  return { url: siteUrl, strategy, at: Date.now(), score: score === null ? null : Math.round(score * 100), metrics, field, fixes };
}
